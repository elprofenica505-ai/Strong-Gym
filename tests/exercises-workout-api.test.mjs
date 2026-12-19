import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const loadRoute = async () => {
  const source = readFileSync(new URL("../src/app/api/exercises/workout/route.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/from "([^"]+)"/g, (_, name) => {
    const modules = {
      "next/server": import.meta.resolve("next/server.js"),
      zod: import.meta.resolve("zod"),
      "@/lib/data/queries": dataUrl("export const getCurrentUser=async()=>globalThis.__wk.user;"),
      "@/lib/security/same-origin": dataUrl("export const sameOrigin=()=>globalThis.__wk.sameOrigin;"),
      "@/lib/exercises/queries": dataUrl(`export const saveMemberWorkout=async(input)=>{globalThis.__wk.calls.push(input);return globalThis.__wk.result;};`),
    };
    assert.ok(modules[name], `la ruta importa ${name} y la prueba no lo cubre`);
    return `from ${JSON.stringify(modules[name])}`;
  });
  return import(dataUrl(code));
};
const { POST } = await loadRoute();
const log = {
  routineName: "Fuerza A · Lunes",
  routineType: "standard",
  durationMinutes: 45,
  notes: null,
  exercises: [{ name: "Sentadilla", sets: [{ reps: 10, weightKg: 20, completed: true }] }],
};
async function post(body, overrides = {}) {
  globalThis.__wk = { user: { id: "member-1", role: "member" }, sameOrigin: true, result: { ok: true, id: "session-1" }, calls: [], ...overrides };
  const response = await POST(new Request("https://gym.example/api/exercises/workout", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://gym.example" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));
  return response;
}

test("el registro de entrenamiento rechaza solicitudes desde otro origen", async () => {
  const response = await post(log, { sameOrigin: false });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "ORIGIN");
  assert.equal(globalThis.__wk.calls.length, 0);
});

test("el registro requiere sesión y no escribe sin usuario", async () => {
  const response = await post(log, { user: null });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "AUTH");
  assert.equal(globalThis.__wk.calls.length, 0);
});

test("valida cada serie y rechaza datos adicionales como clientId", async () => {
  for (const invalid of [
    { ...log, clientId: "otra-ficha" },
    { ...log, exercises: [] },
    { ...log, exercises: [{ name: "", sets: [{ reps: 10, weightKg: null, completed: true }] }] },
    { ...log, exercises: [{ name: "Press", sets: [{ reps: 10.5, weightKg: null, completed: true }] }] },
    { ...log, exercises: [{ name: "Press", sets: [{ reps: 10, weightKg: 1001, completed: true }] }] },
    "no es json",
  ]) {
    const response = await post(invalid);
    assert.equal(response.status, 422, `aceptó ${JSON.stringify(invalid).slice(0, 80)}`);
    assert.equal((await response.json()).code, "INVALID");
    assert.equal(globalThis.__wk.calls.length, 0);
  }
});

test("envía resultados de la sesión a la base sin aceptar clientId", async () => {
  const response = await post(log);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, id: "session-1" });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(globalThis.__wk.calls[0], log);
});

test("los códigos de permisos de la base se traducen a mensajes seguros", async () => {
  for (const [code, status] of [["NO_ACTIVE_MEMBER", 409], ["AGE_RESTRICTED", 409], ["INVALID", 422], ["AUTH", 403]]) {
    const response = await post(log, { result: { ok: false, code } });
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  }
});
