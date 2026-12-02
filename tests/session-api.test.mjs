import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { rateLimitStub } from "./helpers/rate-limit-stub.mjs";

/**
 * `/api/exercises/session` — la sesión guiada del cliente (EX-09).
 *
 * La ruta sólo valida la forma del pedido y deja que la base resuelva de quién
 * es la sesión (`SESSION_NOT_FOUND` si es ajena). Lo que se cuida acá:
 *   · el mismo origen que las demás rutas de escritura;
 *   · que un campo que no corresponde (por ejemplo `clientId`) se rechace;
 *   · que cada código de la base llegue con su mensaje y su estado;
 *   · que el límite de abuso (SEG-07) esté enchufado.
 */

const dataUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;

const source = readFileSync(
  new URL("../src/app/api/exercises/session/route.ts", import.meta.url),
  "utf8",
);

const sessionCalls = [];
const sessionModule = `
  const record = (value) => {
    globalThis.__sn.calls.push(value);
    return globalThis.__sn.result;
  };
  export const startWorkoutSession = async () => record({ kind: "start" });
  export const logWorkoutSet = async (input) => record({ kind: "log", input });
  export const unlogWorkoutSet = async (input) => record({ kind: "unlog", input });
  export const finishWorkoutSession = async (sessionId) => record({ kind: "finish", sessionId });
`;

const modules = {
  "next/server": import.meta.resolve("next/server.js"),
  zod: import.meta.resolve("zod"),
  "@/lib/data/queries": dataUrl("export const getCurrentUser = async () => globalThis.__sn.user;"),
  "@/lib/security/same-origin": dataUrl("export const sameOrigin = () => globalThis.__sn.sameOrigin;"),
  "@/lib/exercises/session": dataUrl(sessionModule),
  "@/lib/security/rate-limit": dataUrl(rateLimitStub),
};

const code = ts
  .transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  .outputText.replace(/from "([^"]+)"/g, (_, name) => {
    assert.ok(modules[name], `la ruta importa ${name} y la prueba no lo cubre`);
    return `from ${JSON.stringify(modules[name])}`;
  });
const { POST } = await import(dataUrl(code));

const SESSION_ID = "11111111-1111-4111-8111-111111111111";

const post = async (body, overrides = {}) => {
  globalThis.__sn = {
    user: { id: "u1", role: "client" },
    sameOrigin: true,
    result: { ok: true },
    calls: sessionCalls,
    ...overrides,
  };
  globalThis.__sn.calls.length = 0;
  globalThis.__rateLimit =
    "rateLimit" in overrides ? overrides.rateLimit : undefined;
  return POST(
    new Request("https://gym.example/api/exercises/session", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://gym.example" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
};

test("la sesión no se toca desde otro sitio", async () => {
  const response = await post({ action: "start" }, { sameOrigin: false });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "ORIGIN");
  assert.equal(sessionCalls.length, 0);
});

test("sin sesión no se registra nada", async () => {
  const response = await post({ action: "start" }, { user: null });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "AUTH");
  assert.equal(sessionCalls.length, 0);
});

test("un pedido mal formado se rechaza antes de llegar a la base", async () => {
  const invalidos = [
    { action: "empezar" },
    { action: "log", sessionId: "no-es-uuid", exerciseId: "leg-press", setNumber: 1, reps: 10 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "", setNumber: 1, reps: 10 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 0, reps: 10 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 51, reps: 10 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 1, reps: 0 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 1, reps: 1000 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 1, reps: 10, weightKg: -1 },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 1, reps: 10, weightKg: 1000 },
    { action: "unlog", sessionId: SESSION_ID, exerciseId: "leg-press" },
    { action: "finish" },
    { action: "finish", sessionId: SESSION_ID, clientId: "otro" },
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 1, reps: 10.5 },
    "no es json",
  ];
  for (const body of invalidos) {
    const response = await post(body);
    assert.equal(response.status, 422, `aceptó ${JSON.stringify(body).slice(0, 70)}`);
    assert.equal((await response.json()).code, "INVALID");
  }
  assert.equal(sessionCalls.length, 0);
});

test("arrancar pasa el pedido a la base sin id de cliente", async () => {
  const session = { id: SESSION_ID, startedAt: "2026-12-02T10:00:00Z", sets: [] };
  const response = await post({ action: "start" }, { result: { ok: true, session, resumed: false } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, session, resumed: false });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(sessionCalls[0], { kind: "start" });
});

test("registrar una serie manda sólo lo que la sesión pide", async () => {
  const set = { exerciseId: "leg-press", setNumber: 2, reps: 10, weightKg: 40, loggedAt: "2026-12-02T10:05:00Z" };
  const response = await post(
    { action: "log", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 2, reps: 10, weightKg: 40 },
    { result: { ok: true, set } },
  );
  assert.deepEqual(await response.json(), { ok: true, set });
  assert.deepEqual(sessionCalls[0], {
    kind: "log",
    input: { sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 2, reps: 10, weightKg: 40 },
  });
});

test("el peso vacío llega como null, no como cero inventado", async () => {
  await post(
    { action: "log", sessionId: SESSION_ID, exerciseId: "push-up", setNumber: 1, reps: 15 },
    { result: { ok: true, set: { exerciseId: "push-up", setNumber: 1, reps: 15, weightKg: null, loggedAt: "" } } },
  );
  assert.equal(sessionCalls[0].input.weightKg, null);
});

test("quitar y terminar pasan el id de la sesión, no un cliente", async () => {
  await post(
    { action: "unlog", sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 3 },
    { result: { ok: true } },
  );
  assert.deepEqual(sessionCalls[0], {
    kind: "unlog",
    input: { sessionId: SESSION_ID, exerciseId: "leg-press", setNumber: 3 },
  });

  const summary = { sessionId: SESSION_ID, startedAt: "", finishedAt: "", durationSeconds: 60, exercises: 1, sets: 1, reps: 10, volumeKg: 400, detail: [] };
  const response = await post(
    { action: "finish", sessionId: SESSION_ID },
    { result: { ok: true, summary, discarded: false } },
  );
  assert.deepEqual(await response.json(), { ok: true, discarded: false, summary });
  assert.deepEqual(sessionCalls[0], { kind: "finish", sessionId: SESSION_ID });
});

test("terminar sin series responde que se descartó", async () => {
  const response = await post(
    { action: "finish", sessionId: SESSION_ID },
    { result: { ok: true, summary: null, discarded: true } },
  );
  assert.deepEqual(await response.json(), { ok: true, discarded: true, summary: null });
});

test("cada error de la base llega con su mensaje y su código de estado", async () => {
  const casos = [
    ["NO_CLIENT", 409],
    ["NO_ROUTINE", 409],
    ["SESSION_NOT_FOUND", 404],
    ["SESSION_CLOSED", 409],
    ["NOT_FOUND", 404],
    ["INVALID", 422],
    ["AUTH", 403],
  ];
  for (const [code, status] of casos) {
    const response = await post(
      { action: "start" },
      { result: { ok: false, code } },
    );
    const body = await response.json();
    assert.equal(response.status, status, `${code} debería responder ${status}`);
    assert.equal(body.code, code);
    assert.ok(body.message && body.message.length > 10, `${code} sin mensaje claro`);
  }

  const raro = await post({ action: "start" }, { result: { ok: false, code: "PGRST202" } });
  assert.equal(raro.status, 503);
  assert.equal((await raro.json()).code, "UNKNOWN");
});

test("el límite de abuso corta el pedido con 429 y los segundos que faltan", async () => {
  const response = await post(
    { action: "start" },
    { rateLimit: { allowed: false, retryAfterSeconds: 42, source: "shared" } },
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "42");
  assert.equal((await response.json()).retryAfterSeconds, 42);
  assert.equal(sessionCalls.length, 0, "un pedido limitado no llega a la base");
});
