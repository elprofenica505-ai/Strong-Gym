import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";
import { rateLimitStub } from "./helpers/rate-limit-stub.mjs";

const LEAD_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const request = (body) =>
  new Request("https://strong.test/api/trial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const validBody = {
  name: "Ana Prueba",
  phone: "8888 7777",
  email: "Ana@Ejemplo.COM",
  interest: "boxing",
};

const scopedRateLimitStub = `
${rateLimitStub.replace("export const checkRateLimit", "const defaultCheckRateLimit")}
export const checkRateLimit = async (input) => {
  if (typeof globalThis.__rateLimitFn === "function") {
    return globalThis.__rateLimitFn(input);
  }
  return defaultCheckRateLimit(input);
};
`;

const load = (env = {}) =>
  createLoader({
    "@/lib/security/rate-limit": scopedRateLimitStub,
    "server-only": "export {};",
    "@/lib/supabase/env": `export const isSupabaseConfigured=${
      env.configured ?? "true"
    };export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=${
      env.unavailable ?? "false"
    };`,
    "@/lib/supabase/server":
      "export const getSupabaseServerClient=async()=>globalThis.__trialDb();",
    "@/lib/auth/lead-invite":
      "export const inviteLeadByEmail=async(input)=>globalThis.__inviteLead(input);",
  })("app/api/trial/route.ts");

function captureDb({ leadId = LEAD_ID } = {}) {
  const calls = [];
  const invites = [];
  globalThis.__trialDb = () => ({
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: leadId, error: null };
    },
  });
  globalThis.__inviteLead = async (input) => {
    invites.push(input);
    return { status: "invited" };
  };
  return { calls, invites };
}

test("trial: sin Supabase conectado devuelve 503, no éxito demo", async () => {
  captureDb();
  const api = await load({ configured: "false", unavailable: "true" });
  const res = await api.POST(request(validBody));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "DEMO");
});

test("trial: payload inválido (incluido email faltante) responde 422", async () => {
  const { calls, invites } = captureDb();
  const api = await load();
  const res = await api.POST(request({ name: "A", phone: "1" }));
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.error, "INVALID");
  assert.ok(body.fields.includes("name"));
  assert.ok(body.fields.includes("phone"));
  assert.ok(body.fields.includes("email"));
  assert.equal(calls.length, 0, "nada llegó al RPC");
  assert.equal(invites.length, 0, "no se envió invitación");
});

test("trial: el honeypot responde ok SIN guardar ni invitar", async () => {
  const { calls, invites } = captureDb();
  const api = await load();
  const res = await api.POST(
    request({ ...validBody, website: "http://spam.example" }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.length, 0, "el honeypot no debe llegar al RPC");
  assert.equal(invites.length, 0, "el honeypot no debe invitar");
});

test("trial: éxito responde SÓLO { ok: true }, guarda email normalizado e invita", async () => {
  const { calls, invites } = captureDb();
  const api = await load();
  const res = await api.POST(request(validBody));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  // deepEqual estricto: la respuesta no filtra nombre, teléfono, correo ni estado de invitación.
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "embudo_guardar_lead");
  assert.equal(calls[0].args.p_full_name, "Ana Prueba");
  assert.equal(calls[0].args.p_email, "ana@ejemplo.com");
  assert.equal(calls[0].args.p_source, "landing");
  assert.equal(calls[0].args.p_interest, "Boxeo");
  assert.equal(calls[0].args.p_locale, "es");
  assert.deepEqual(invites, [
    {
      leadId: LEAD_ID,
      email: "ana@ejemplo.com",
      fullName: "Ana Prueba",
      phone: "8888 7777",
      locale: "es",
      force: false,
    },
  ]);
});

test("trial: si la invitación falla o el correo ya existe, igual responde { ok: true } sin enumerar", async () => {
  captureDb();
  for (const behavior of [
    async () => ({ status: "already_registered" }),
    async () => ({ status: "unconfigured" }),
    async () => {
      throw new Error("SMTP_SECRET_ERR");
    },
  ]) {
    globalThis.__inviteLead = behavior;
    const api = await load();
    const res = await api.POST(request(validBody));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  }
});

test("trial: el tope por correo omite la invitación pero conserva el alta del lead", async () => {
  const { calls, invites } = captureDb();
  globalThis.__rateLimitFn = async (input) =>
    input.scope === "trial_invite_email"
      ? { allowed: false, retryAfterSeconds: 3600, source: "shared" }
      : { allowed: true, retryAfterSeconds: 0, source: "shared" };
  try {
    const api = await load();
    const res = await api.POST(request(validBody));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(calls.length, 1, "el lead sí se guardó");
    assert.equal(invites.length, 0, "la invitación se omitió por límite");
  } finally {
    delete globalThis.__rateLimitFn;
  }
});

test("trial: cuando el límite del formulario corta, responde 429", async () => {
  const { invites } = captureDb();
  globalThis.__rateLimit = { allowed: false, retryAfterSeconds: 30 };
  try {
    const api = await load();
    const res = await api.POST(request(validBody));
    assert.equal(res.status, 429);
    assert.equal((await res.json()).error, "RATE_LIMIT");
    assert.equal(res.headers.get("Retry-After"), "30");
    assert.equal(invites.length, 0);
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

test("inviteLeadByEmail: respeta invited_at, marca envío y clasifica errores", async () => {
  const { inviteLeadByEmail } = await createLoader({
    "server-only": "export {};",
    "@/config/site": 'export const getSiteUrl = () => "https://strong.example";',
    "@/lib/supabase/admin":
      "export const getSupabaseAdminClient = () => globalThis.__adminClient;",
  })("lib/auth/lead-invite.ts");

  // 1) Sin clave de servicio
  globalThis.__adminClient = null;
  assert.deepEqual(
    await inviteLeadByEmail({ email: "ana@ejemplo.com", fullName: "Ana" }),
    { status: "unconfigured" },
  );

  // 2) Ya invitado con force=false no vuelve a llamar a Supabase Auth
  let authCalls = 0;
  let updates = [];
  const makeAdmin = ({ invitedAt = null, authResult } = {}) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { invited_at: invitedAt }, error: null }),
        }),
      }),
      update: (patch) => ({
        eq: async (_col, id) => {
          updates.push({ id, patch });
          return { error: null };
        },
      }),
    }),
    auth: {
      admin: {
        inviteUserByEmail: async (email, options) => {
          authCalls += 1;
          return authResult(email, options);
        },
      },
    },
  });

  globalThis.__adminClient = makeAdmin({
    invitedAt: "2026-12-15T10:00:00Z",
    authResult: async () => ({ data: { user: { id: "u-1" } }, error: null }),
  });
  assert.deepEqual(
    await inviteLeadByEmail({
      leadId: LEAD_ID,
      email: "Ana@Ejemplo.com",
      fullName: "Ana",
      force: false,
    }),
    { status: "already_invited" },
  );
  assert.equal(authCalls, 0);

  // 3) Envío exitoso con force=true y registro de invited_at / invited_user_id
  let captured = null;
  globalThis.__adminClient = makeAdmin({
    invitedAt: "2026-12-15T10:00:00Z",
    authResult: async (email, options) => {
      captured = { email, options };
      return { data: { user: { id: "u-99" } }, error: null };
    },
  });
  assert.deepEqual(
    await inviteLeadByEmail({
      leadId: LEAD_ID,
      email: " Ana@Ejemplo.COM ",
      fullName: "Ana Prueba",
      phone: "+505 8888-7777",
      locale: "en",
      force: true,
    }),
    { status: "invited" },
  );
  assert.equal(captured.email, "ana@ejemplo.com");
  assert.equal(captured.options.redirectTo, "https://strong.example/en/recuperar/actualizar");
  assert.deepEqual(captured.options.data, {
    full_name: "Ana Prueba",
    phone: "50588887777",
    locale: "en",
  });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].id, LEAD_ID);
  assert.equal(updates[0].patch.invited_user_id, "u-99");
  assert.ok(updates[0].patch.invited_at);

  // 4) Clasificación de email_exists, 429 y error genérico
  for (const [error, expected] of [
    [{ code: "email_exists", status: 422 }, "already_registered"],
    [{ message: "A user with this email address has already been registered" }, "already_registered"],
    [{ status: 429, code: "over_email_send_rate_limit" }, "rate_limited"],
    [{ status: 500, message: "private smtp detail" }, "error"],
  ]) {
    globalThis.__adminClient = makeAdmin({
      authResult: async () => ({ data: { user: null }, error }),
    });
    assert.deepEqual(
      await inviteLeadByEmail({ email: "x@ejemplo.com", fullName: "X" }),
      { status: expected },
    );
  }
  delete globalThis.__adminClient;
});
