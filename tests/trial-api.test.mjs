import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";
import { rateLimitStub } from "./helpers/rate-limit-stub.mjs";

const request = (body) =>
  new Request("https://strong.test/api/trial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const validBody = {
  name: "Ana Prueba",
  phone: "8888 7777",
  interest: "boxing",
};

const load = (env = {}) =>
  createLoader({
    "@/lib/security/rate-limit": rateLimitStub,
    "server-only": "export {};",
    "@/lib/supabase/env": `export const isSupabaseConfigured=${
      env.configured ?? "true"
    };export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=${
      env.unavailable ?? "false"
    };`,
    "@/lib/supabase/server":
      "export const getSupabaseServerClient=async()=>globalThis.__trialDb();",
  })("app/api/trial/route.ts");

function captureDb() {
  const calls = [];
  globalThis.__trialDb = () => ({
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: null, error: null };
    },
  });
  return calls;
}

test("trial: sin Supabase conectado devuelve 503, no éxito demo", async () => {
  const api = await load({ configured: "false", unavailable: "true" });
  const res = await api.POST(request(validBody));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "DEMO");
});

test("trial: payload inválido responde 422 con los campos", async () => {
  const calls = captureDb();
  const api = await load();
  const res = await api.POST(request({ name: "A", phone: "1" }));
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.error, "INVALID");
  assert.ok(body.fields.includes("name"));
  assert.ok(body.fields.includes("phone"));
  assert.equal(calls.length, 0, "nada llegó al RPC");
});

test("trial: el honeypot responde ok SIN guardar nada", async () => {
  const calls = captureDb();
  const api = await load();
  const res = await api.POST(
    request({ ...validBody, website: "http://spam.example" }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.length, 0, "el honeypot no debe llegar al RPC");
});

test("trial: éxito responde SÓLO { ok: true } y llama al RPC", async () => {
  const calls = captureDb();
  const api = await load();
  const res = await api.POST(request(validBody));
  assert.equal(res.status, 200);
  // deepEqual estricto: la respuesta no filtra nombre, teléfono ni id.
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "embudo_guardar_lead");
  assert.equal(calls[0].args.p_full_name, "Ana Prueba");
  assert.equal(calls[0].args.p_source, "landing");
  assert.equal(calls[0].args.p_interest, "Boxeo");
  assert.equal(calls[0].args.p_locale, "es");
});

test("trial: cuando el límite de abuso corta, responde 429", async () => {
  captureDb();
  globalThis.__rateLimit = { allowed: false, retryAfterSeconds: 30 };
  try {
    const api = await load();
    const res = await api.POST(request(validBody));
    assert.equal(res.status, 429);
    assert.equal((await res.json()).error, "RATE_LIMIT");
    assert.equal(res.headers.get("Retry-After"), "30");
  } finally {
    delete globalThis.__rateLimit;
  }
});

test("trial: sin cliente Supabase responde 503 sin detalles", async () => {
  globalThis.__trialDb = () => null;
  try {
    const api = await load();
    const res = await api.POST(request(validBody));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, "UNAVAILABLE");
  } finally {
    delete globalThis.__trialDb;
  }
});

test("trial: un error del RPC no filtra detalles internos", async () => {
  globalThis.__trialDb = () => ({
    rpc: async () => ({ data: null, error: { message: "SECRET_DETAIL" } }),
  });
  try {
    const api = await load();
    const res = await api.POST(request(validBody));
    assert.equal(res.status, 500);
    const text = JSON.stringify(await res.json());
    assert.ok(!text.includes("SECRET_DETAIL"), "no filtrar el error interno");
  } finally {
    delete globalThis.__trialDb;
  }
});
