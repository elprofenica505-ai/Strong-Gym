import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";
import { rateLimitStub } from "./helpers/rate-limit-stub.mjs";

const ORIGIN = "https://gym.example";
const url = `${ORIGIN}/api/admin/leads`;

function makeDb({ leads = [], lead = null, message = null, rpcError = null } = {}) {
  const calls = { from: [], rpc: [] };
  const db = {
    from(table) {
      calls.from.push(table);
      if (table === "embudo_leads") {
        return {
          select: () => ({
            order: () => ({
              limit: async () => ({ data: leads, error: null }),
            }),
            eq: () => ({
              maybeSingle: async () => ({ data: lead, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: message, error: null }),
          }),
        }),
      };
    },
    rpc: async (name, args) => {
      calls.rpc.push({ name, args });
      return { data: null, error: rpcError };
    },
  };
  return { db, calls };
}

const load = (configured = "true") =>
  createLoader({
    "server-only": "export {};",
    "@/lib/security/rate-limit": rateLimitStub,
    "@/lib/supabase/env": `export const isSupabaseConfigured=${configured};export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=false;`,
    "@/lib/supabase/server":
      "export const getSupabaseServerClient=async()=>globalThis.__leadsDb();",
    "@/lib/data/queries":
      "export const getCurrentUser=async()=>globalThis.__leadsUser;",
    "@/lib/auth/lead-invite":
      "export const inviteLeadByEmail=async(input)=>globalThis.__adminInvite(input);",
  })("app/api/admin/leads/route.ts");

function setUser(role) {
  globalThis.__leadsUser = role
    ? { id: "test-user", role, mfa: "ok" }
    : null;
}

const post = (body, origin = ORIGIN) =>
  new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "gym.example",
      origin,
    },
    body: JSON.stringify(body),
  });

const today = new Date().toISOString().slice(0, 10);

test("leads: sin sesión 401 y sin tocar la base; trainer 403", async () => {
  const api = await load();
  for (const [role, status] of [
    [null, 401],
    ["trainer", 403],
    ["member", 403],
  ]) {
    setUser(role);
    const { db, calls } = makeDb();
    globalThis.__leadsDb = () => db;
    assert.equal((await api.GET()).status, status);
    assert.equal(calls.from.length + calls.rpc.length, 0);
  }
});

test("leads: GET devuelve la lista y el conteo de seguimiento pendiente", async () => {
  setUser("cashier");
  const leads = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      full_name: "Vence Hoy",
      phone: "88887777",
      status: "nuevo",
      next_follow_up: today,
      created_at: "2026-12-01T10:00:00Z",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      full_name: "Futura",
      phone: "88886666",
      status: "contactado",
      next_follow_up: "2099-01-01",
      created_at: "2026-12-02T10:00:00Z",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      full_name: "Ya Es Cliente",
      phone: "88885555",
      status: "cliente",
      next_follow_up: today,
      created_at: "2026-12-03T10:00:00Z",
    },
  ];
  const { db } = makeDb({ leads });
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.GET();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.leads.length, 3);
  assert.equal(body.pendingFollowUp, 1, "sólo la vencida activa cuenta");
});

test("leads: sin Supabase conectado responde 503", async () => {
  setUser("admin");
  const api = await load("false");
  assert.equal((await api.GET()).status, 503);
});

test("leads: POST cross-origin se rechaza", async () => {
  setUser("admin");
  const api = await load();
  const res = await api.POST(
    post({ action: "status", id: "11111111-1111-4111-8111-111111111111", status: "nuevo" }, "https://evil.example"),
  );
  assert.equal(res.status, 403);
});

test("leads: payload inválido responde 422 sin llegar a la base", async () => {
  setUser("admin");
  const { db, calls } = makeDb();
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(post({ action: "status", status: "volando" }));
  assert.equal(res.status, 422);
  assert.equal(calls.rpc.length, 0);
});

test("leads: cambiar estado llama a embudo_marcar con los argumentos", async () => {
  setUser("cashier");
  const { db, calls } = makeDb();
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(
    post({
      action: "status",
      id: "11111111-1111-4111-8111-111111111111",
      status: "interesado",
      nextFollowUp: "2026-12-20",
      notes: "Llamar después",
    }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(calls.rpc[0], {
    name: "embudo_marcar",
    args: {
      p_id: "11111111-1111-4111-8111-111111111111",
      p_status: "interesado",
      p_next_follow_up: "2026-12-20",
      p_notes: "Llamar después",
      p_clear_follow_up: false,
    },
  });
});

test("leads: quitar la fecha manda clearFollowUp y null", async () => {
  setUser("cashier");
  const { db, calls } = makeDb();
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(
    post({
      action: "status",
      id: "11111111-1111-4111-8111-111111111111",
      status: "contactado",
      clearFollowUp: true,
    }),
  );
  assert.equal(res.status, 200);
  assert.equal(calls.rpc[0].args.p_clear_follow_up, true);
  assert.equal(calls.rpc[0].args.p_next_follow_up, null);
});

test("leads: lead inexistente responde 404", async () => {
  setUser("admin");
  const { db } = makeDb({
    rpcError: { message: "LEAD_NO_ENCONTRADO" },
  });
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(
    post({
      action: "status",
      id: "99999999-9999-4999-8999-999999999999",
      status: "nuevo",
    }),
  );
  assert.equal(res.status, 404);
});

test("leads: consulta sin teléfono no pasa a prospecto", async () => {
  setUser("cashier");
  const { db, calls } = makeDb({
    message: {
      name: "Sin Teléfono",
      phone: null,
      subject: "info",
      locale: "es",
    },
  });
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(
    post({
      action: "from-message",
      messageId: "44444444-4444-4444-8444-444444444444",
    }),
  );
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error, "PHONE_MISSING");
  assert.equal(calls.rpc.length, 0);
});

test("leads: pasar a prospecto crea el lead con source manual", async () => {
  setUser("cashier");
  const { db, calls } = makeDb({
    message: {
      name: "Ana Consulta",
      phone: "+505 8888 7777",
      subject: "trial",
      locale: "es",
    },
  });
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(
    post({
      action: "from-message",
      messageId: "44444444-4444-4444-8444-444444444444",
    }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(calls.rpc[0], {
    name: "embudo_guardar_lead",
    args: {
      p_full_name: "Ana Consulta",
      p_phone: "50588887777",
      p_email: null,
      p_source: "manual",
      p_interest: "trial",
      p_locale: "es",
    },
  });
});

test("leads: pasar a prospecto conserva el correo en minúsculas cuando el mensaje lo trae", async () => {
  setUser("cashier");
  const { db, calls } = makeDb({
    message: {
      name: "Ana Correo",
      phone: "88887777",
      email: " Ana@Ejemplo.COM ",
      subject: "trial",
      locale: "en",
    },
  });
  globalThis.__leadsDb = () => db;
  const api = await load();
  const res = await api.POST(
    post({
      action: "from-message",
      messageId: "44444444-4444-4444-8444-444444444444",
    }),
  );
  assert.equal(res.status, 200);
  assert.equal(calls.rpc[0].args.p_email, "ana@ejemplo.com");
});

test("leads: invite valida existencia, correo y traduce el resultado del envío", async () => {
  setUser("admin");
  const leadId = "11111111-1111-4111-8111-111111111111";
  const api = await load();

  // Inexistente -> 404
  globalThis.__leadsDb = () => makeDb({ lead: null }).db;
  assert.equal((await api.POST(post({ action: "invite", id: leadId }))).status, 404);

  // Sin correo -> 422
  globalThis.__leadsDb = () =>
    makeDb({ lead: { id: leadId, full_name: "Sin Mail", phone: "88887777", email: null, locale: "es" } }).db;
  const noMail = await api.POST(post({ action: "invite", id: leadId }));
  assert.equal(noMail.status, 422);
  assert.equal((await noMail.json()).error, "EMAIL_MISSING");

  // Con correo -> envía con force=true y mapea respuestas
  const validLead = {
    id: leadId,
    full_name: "Ana Lead",
    phone: "88887777",
    email: "Ana@Ejemplo.COM",
    locale: "es",
  };
  for (const [status, httpStatus, expectedError] of [
    ["invited", 200, null],
    ["already_registered", 409, "ALREADY_REGISTERED"],
    ["rate_limited", 429, "RATE_LIMIT"],
    ["unconfigured", 503, "INVITE_UNCONFIGURED"],
    ["error", 502, "INVITE_FAILED"],
  ]) {
    let seen = null;
    globalThis.__leadsDb = () => makeDb({ lead: validLead }).db;
    globalThis.__adminInvite = async (input) => {
      seen = input;
      return { status };
    };
    const res = await api.POST(post({ action: "invite", id: leadId }));
    assert.equal(res.status, httpStatus);
    assert.equal(seen.email, "ana@ejemplo.com");
    assert.equal(seen.force, true);
    const body = await res.json();
    if (expectedError) assert.equal(body.error, expectedError);
    else assert.equal(body.ok, true);
  }
});
