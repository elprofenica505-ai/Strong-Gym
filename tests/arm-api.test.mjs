import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";
import { rateLimitStub } from "./helpers/rate-limit-stub.mjs";

/**
 * API pública del asistente ARM (`/api/arm`).
 *
 * Lo que se cuida acá:
 *  · token por sesión (uuid) — sin token válido no hay nada que leer;
 *  · validación + honeypot + límite de abuso;
 *  · el canal nace apagado y la respuesta nunca filtra PII ni precios.
 */

const ORIGIN = "https://gym.example";
const TOKEN = "11111111-2222-4333-8444-555555555555";

const request = (body, path = "/api/arm") =>
  new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "gym.example",
      origin: ORIGIN,
    },
    body: JSON.stringify(body),
  });

const getRequest = (query) =>
  new Request(`${ORIGIN}/api/arm?${query}`, {
    headers: { host: "gym.example" },
  });

const load = (env = {}) =>
  createLoader({
    "server-only": "export {};",
    "next/image": `export default function Image(props){ return "img"; }`,
    "@/lib/supabase/env": `export const isSupabaseConfigured=${
      env.configured ?? "true"
    };export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=false;`,
    "@/lib/supabase/server":
      "export const getSupabaseServerClient=async()=>globalThis.__armDb();",
    "@/lib/security/rate-limit": rateLimitStub,
  })("app/api/arm/route.ts");

/**
 * Doble de base: registra RPCs y devuelve el guion que cada prueba necesite.
 * `canal` simula el interruptor de `arm_channels.interno`.
 */
function captureDb({
  canal = true,
  historial = null,
  conocimiento = [],
  ajustes = null,
  rpcError = null,
} = {}) {
  const calls = [];
  const db = {
    from(table) {
      if (table === "arm_channels") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { enabled: canal },
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`tabla inesperada en el test: ${table}`);
    },
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (rpcError) return { data: null, error: { message: rpcError } };
      if (name === "arm_historial") return { data: historial, error: null };
      if (name === "arm_conocimiento") {
        return { data: conocimiento, error: null };
      }
      if (name === "arm_ajustes") return { data: ajustes, error: null };
      return { data: null, error: null };
    },
  };
  globalThis.__armDb = () => db;
  return calls;
}

test("arm: sin token uuid no se lee ni se escribe nada", async () => {
  const calls = captureDb();
  const api = await load();

  const resPost = await api.POST(
    request({ token: "no-uuid", text: "hola" }),
  );
  assert.equal(resPost.status, 400);
  assert.equal((await resPost.json()).error, "TOKEN_INVALIDO");

  const resGet = await api.GET(getRequest("token=abc"));
  assert.equal(resGet.status, 400);
  assert.equal((await resGet.json()).error, "TOKEN_INVALIDO");

  assert.equal(calls.length, 0, "ningún RPC con token inválido");
});

test("arm: validación, honeypot y límite de abuso", async () => {
  // Texto vacío → 400 (schema) sin tocar la base.
  let calls = captureDb();
  let api = await load();
  let res = await api.POST(request({ token: TOKEN, text: "" }));
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);

  // Honeypot: respuesta falsa, SIN escribir en la base.
  res = await api.POST(
    request({ token: TOKEN, text: "hola", website: "http://spam" }),
  );
  assert.equal(res.status, 200);
  const honeypotBody = await res.json();
  assert.ok(honeypotBody.reply, "siempre responde algo creíble");
  assert.equal(calls.length, 0, "el honeypot no llega a la base");

  // Límite público → 429 con Retry-After.
  calls = captureDb();
  globalThis.__rateLimit = { allowed: false, retryAfterSeconds: 30 };
  try {
    api = await load();
    res = await api.POST(request({ token: TOKEN, text: "hola" }));
    assert.equal(res.status, 429);
    assert.equal((await res.json()).error, "RATE_LIMIT");
    assert.equal(res.headers.get("Retry-After"), "30");
    assert.equal(calls.length, 0, "cortado antes de la base");
  } finally {
    delete globalThis.__rateLimit;
  }
});

test("arm: canal apagado por defecto y respuesta sin PII", async () => {
  // GET con el canal apagado → enabled:false (el widget no se monta).
  let api = await load();
  captureDb({ canal: false });
  let res = await api.GET(getRequest(`token=${TOKEN}`));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { enabled: false, mensajes: [] });

  // POST con el canal apagado → 403, nada escrito.
  let calls = captureDb({ canal: false });
  res = await api.POST(request({ token: TOKEN, text: "hola" }));
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, "CANAL_APAGADO");
  assert.equal(calls.length, 0, "canal apagado no escribe");

  // GET con el canal encendido pero sin hilo → no enumera nada.
  api = await load();
  captureDb({ canal: true, historial: null });
  res = await api.GET(getRequest(`token=${TOKEN}`));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.enabled, true);
  assert.deepEqual(body.mensajes, []);
  assert.deepEqual(body.contacto, { full_name: null, phone: null, socio: false });

  // POST happy-path: la respuesta es SÓLO reply + contacto del propio hilo
  // (deepEqual estricto: ni precios, ni ids, ni datos de terceros).
  calls = captureDb({
    canal: true,
    historial: {
      contacto: { full_name: null, phone: null, socio: false, status: "abierta" },
      mensajes: [],
    },
    conocimiento: [],
    ajustes: {
      assistant_name: "ARM",
      welcome_es: "¡Hola!",
      welcome_en: "Hi!",
      fallback_es: "Te lo confirma el equipo.",
      fallback_en: "The team will confirm.",
      hours_es: "Horario de prueba.",
      hours_en: "Test hours.",
    },
  });
  api = await load();
  res = await api.POST(request({ token: TOKEN, text: "hola" }));
  assert.equal(res.status, 200);
  const ok = await res.json();
  assert.deepEqual(Object.keys(ok).sort(), ["contacto", "reply"]);
  assert.equal(typeof ok.reply, "string");
  assert.ok(
    !/\d+\s?(USD|NIO|\$)/.test(ok.reply),
    "el bot nunca inventa precios",
  );
  // El flujo pasó por los RPC esperados.
  const nombres = calls.map((c) => c.name);
  assert.ok(nombres.includes("arm_enviar_visitante"));
  assert.ok(nombres.includes("arm_responder_asistente"));
});

test("arm: el socio no es capturado y el bot no le responde datos", async () => {
  const calls = captureDb({
    canal: true,
    historial: {
      contacto: {
        full_name: "Socio Prueba",
        phone: "88881234",
        socio: true,
        status: "abierta",
      },
      mensajes: [],
    },
  });
  const api = await load();
  const res = await api.POST(request({ token: TOKEN, text: "hola" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.reply.includes("equipo"));
  // Ni vincular ni anotar: nada de captura con la ficha del socio.
  const nombres = calls.map((c) => c.name);
  assert.ok(!nombres.includes("arm_vincular_contacto"));
  assert.ok(!nombres.includes("arm_anotar_contacto"));
});

test("arm: GET sólo devuelve el hilo del propio token (sin enumerar)", async () => {
  // Un token sin hilo recibe la respuesta vacía; jamás una lista de hilos.
  captureDb({ canal: true, historial: null });
  const api = await load();
  const res = await api.GET(getRequest(`token=${TOKEN}&leer=1`));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(Array.isArray(body.mensajes), true);
  assert.equal(body.mensajes.length, 0);
  assert.equal("threads" in body, false, "no se filtra la bandeja");
});

test("arm (demo): sin Supabase el widget se ve y el bot responde con la semilla", async () => {
  // GET → enabled:true con la bienvenida de la semilla (el widget se monta).
  let api = await load({ configured: "false" });
  let res = await api.GET(getRequest(`token=${TOKEN}&locale=es`));
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.enabled, true);
  assert.ok(body.welcome.includes("asistente"));
  assert.deepEqual(body.mensajes, []);

  // POST → respuesta del conocimiento de demo, sin precios ni PII.
  api = await load({ configured: "false" });
  res = await api.POST(request({ token: TOKEN, text: "¿Dónde están?" }));
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.demo, true);
  assert.ok(body.reply.includes("km 28"));
  assert.ok(!/\d+\s?(USD|NIO|\$)/.test(body.reply));

  // Una pregunta de precios muestra el catálogo DEMO (semilla, igual que
  // el conocimiento): miembros reales del seed, jamás cifras inventadas.
  api = await load({ configured: "false" });
  res = await api.POST(request({ token: TOKEN, text: "¿Cuánto cuesta una membresía?" }));
  assert.equal(res.status, 200);
  body = await res.json();
  assert.ok(body.reply.includes("C$"), "la semilla trae precios");
  assert.ok(body.reply.includes("membres"), "y no inventa otro dato");
  assert.ok(!/US\$\s?\d|8\d{3}/.test(body.reply), "ningún precio ajeno al seed");

  // Sin catálogo (datos vacíos) cae en la reserva honesta: jamás una cifra.
  api = await load({ configured: "false" });
  const loadBrain = createLoader({
    "server-only": "export {};",
    "@/lib/supabase/env": `export const isSupabaseConfigured=true;`,
  });
  const brain = await loadBrain("lib/arm/brain.ts");
  const vacio = brain.responderArm({
    items: [],
    ajustes: null,
    datos: { planes: [], productos: [] },
    estado: { full_name: null, phone: null },
    text: "¿Cuánto cuesta?",
    locale: "es",
  });
  assert.ok(!/\d+\s?(USD|NIO|\$)/.test(vacio.reply));
  assert.ok(vacio.reply.includes("WhatsApp") || vacio.reply.includes("equipo"));

  // WhatsApp/teléfono: responde con el número REAL, jamás precios.
  const wa = brain.responderArm({
    items: [],
    ajustes: null,
    datos: { planes: [], productos: [] },
    estado: { full_name: null, phone: null },
    text: "¿Cuál es el número del WhatsApp del gimnasio?",
    locale: "es",
  });
  assert.ok(wa.reply.includes("50584491486"), "trae el número real de WhatsApp");
  assert.ok(!/C\$|US\$|membres/i.test(wa.reply), "NO devuelve precios");
});
