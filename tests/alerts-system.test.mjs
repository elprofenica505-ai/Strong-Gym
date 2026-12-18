import { test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";

const loadTelegram = createLoader();
const {
  buildEscalationDigestLines,
  escapeTelegramHtml,
  readOwnerTelegramConfig,
  sendOwnerTelegram,
} = await loadTelegram("lib/alerts/owner-telegram.ts");

const { verifyCronAuth, runAlertsEscalation } = await loadTelegram(
  "lib/alerts/escalate.ts",
);

const loadPanelAlerts = createLoader({
  "@/lib/data/queries":
    "export const getCurrentUser = async () => globalThis.__alertsUser;",
  "@/lib/supabase/env":
    "export const isSupabaseConfigured = true; export const DEMO_MODE = false;",
  "@/lib/supabase/server":
    "export const getSupabaseServerClient = async () => globalThis.__alertsDb;",
  "@/lib/security/same-origin":
    "export const sameOrigin = () => globalThis.__alertsSameOrigin ?? true;",
});
const panelAlerts = await loadPanelAlerts("app/api/panel/alerts/route.ts");

test("owner Telegram NUNCA hace fallback al bot técnico del desarrollador", async () => {
  const devOnlyEnv = {
    TELEGRAM_BOT_TOKEN: "dev-bot-secret",
    TELEGRAM_CHAT_ID: "999999",
  };
  assert.equal(readOwnerTelegramConfig(devOnlyEnv), null);

  let called = false;
  const res = await sendOwnerTelegram("pagos", ["Prueba"], {
    env: devOnlyEnv,
    fetchImpl: async () => {
      called = true;
      return new Response("ok", { status: 200 });
    },
  });
  assert.equal(res.sent, false);
  assert.equal(res.reason, "unconfigured");
  assert.equal(called, false);
});

test("owner Telegram enruta cada tema con su message_thread_id y omite los inválidos", async () => {
  const env = {
    TELEGRAM_OWNER_BOT_TOKEN: "owner-token-123",
    TELEGRAM_OWNER_CHAT_ID: "-1001234567890",
    TELEGRAM_OWNER_TOPIC_PAGOS: "11",
    TELEGRAM_OWNER_TOPIC_ENTRADAS: "22",
    TELEGRAM_OWNER_TOPIC_ALERTAS: "no-es-numero",
  };
  const payloads = [];
  const urls = [];
  const fakeFetch = async (url, init) => {
    urls.push(String(url));
    payloads.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  assert.equal((await sendOwnerTelegram("pagos", ["Hola"], { env, fetchImpl: fakeFetch })).sent, true);
  assert.equal((await sendOwnerTelegram("entradas", ["Entró"], { env, fetchImpl: fakeFetch })).sent, true);
  assert.equal((await sendOwnerTelegram("alertas", ["Alerta"], { env, fetchImpl: fakeFetch })).sent, true);

  assert.ok(urls[0].includes("/botowner-token-123/sendMessage"));
  assert.equal(payloads[0].chat_id, "-1001234567890");
  assert.equal(payloads[0].message_thread_id, 11);
  assert.equal(payloads[1].message_thread_id, 22);
  assert.equal("message_thread_id" in payloads[2], false);
  assert.equal(payloads[0].parse_mode, "HTML");

  const notOk = await sendOwnerTelegram("alertas", ["Fallo"], {
    env,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false }), { status: 200 }),
  });
  assert.equal(notOk.sent, false);
  assert.equal(notOk.reason, "http_error");
});

test("escapeTelegramHtml y buildEscalationDigestLines escapan HTML y agrupan avisos", () => {
  assert.equal(escapeTelegramHtml('<script>&"x"'), '&lt;script&gt;&amp;"x"');
  const lines = buildEscalationDigestLines([
    {
      kindLabel: "Pedido online",
      title: "Nuevo pedido <SFG-1>",
      actorLabel: "Ana & Luis",
      amountLabel: "C$ 650",
      elapsedMinutes: 14,
      reminderNumber: 1,
    },
    {
      kindLabel: "Mensaje web",
      title: "Consulta horario",
      actorLabel: "Mario",
      amountLabel: null,
      elapsedMinutes: 25,
      reminderNumber: 2,
    },
  ]);
  const text = lines.join("\n");
  assert.match(text, /2 alertas sin revisar en Caja/);
  assert.match(text, /&lt;SFG-1&gt;/);
  assert.match(text, /Ana &amp; Luis/);
  assert.match(text, /aviso #1/);
  assert.match(text, /aviso #2/);
});

test("verifyCronAuth exige CRON_SECRET >= 16 y Bearer exacto (nunca query string)", () => {
  const secret = "super-secret-cron-token-2026";
  assert.equal(
    verifyCronAuth(new Request("https://gym.test/api/cron/alerts-escalate"), {}),
    "unconfigured",
  );
  assert.equal(
    verifyCronAuth(new Request("https://gym.test/api/cron/alerts-escalate"), {
      CRON_SECRET: "corto",
    }),
    "unconfigured",
  );
  assert.equal(
    verifyCronAuth(
      new Request(`https://gym.test/api/cron/alerts-escalate?secret=${secret}`),
      { CRON_SECRET: secret },
    ),
    "unauthorized",
  );
  assert.equal(
    verifyCronAuth(
      new Request("https://gym.test/api/cron/alerts-escalate", {
        headers: { Authorization: "Bearer wrong" },
      }),
      { CRON_SECRET: secret },
    ),
    "unauthorized",
  );
  assert.equal(
    verifyCronAuth(
      new Request("https://gym.test/api/cron/alerts-escalate", {
        headers: { Authorization: `Bearer ${secret}` },
      }),
      { CRON_SECRET: secret },
    ),
    "ok",
  );
});

function makeCronDb(rows, { failClaimFor = new Set() } = {}) {
  const updates = [];
  return {
    updates,
    from() {
      return {
        select() {
          const q = {
            eq: () => q,
            is: () => q,
            lte: () => q,
            or: () => q,
            order: () => q,
            limit: async () => ({ data: rows, error: null }),
          };
          return q;
        },
        update(patch) {
          let id = null;
          const q = {
            eq(col, val) {
              if (col === "id") id = val;
              return q;
            },
            is: () => q,
            select: () => ({
              maybeSingle: async () => {
                if (id && failClaimFor.has(id)) return { data: null, error: null };
                updates.push({ id, patch });
                return { data: { id }, error: null };
              },
            }),
            then(resolve) {
              updates.push({ id, patch, rollback: true });
              resolve({ data: null, error: null });
            },
          };
          return q;
        },
      };
    },
  };
}

test("runAlertsEscalation envía resumen agrupado, respeta bloqueo optimista y revierte si Telegram falla", async () => {
  const env = {
    CRON_SECRET: "super-secret-cron-token-2026",
    TELEGRAM_OWNER_BOT_TOKEN: "owner-tok",
    TELEGRAM_OWNER_CHAT_ID: "-100999",
  };
  const nowMs = Date.parse("2026-12-17T20:00:00.000Z");
  const rows = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      kind: "order_new",
      title: "Nuevo pedido SFG-10",
      actor_label: "Juan",
      amount_nio: 650,
      created_at: "2026-12-17T19:45:00.000Z",
      last_escalated_at: null,
      escalation_count: 0,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      kind: "contact_message",
      title: "Consulta",
      actor_label: "Ana",
      amount_nio: null,
      created_at: "2026-12-17T19:30:00.000Z",
      last_escalated_at: "2026-12-17T19:45:00.000Z",
      escalation_count: 1,
    },
  ];
  const req = () =>
    new Request("https://gym.test/api/cron/alerts-escalate", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    });

  // 1) Bloqueo optimista omite la fila 2 ya reclamada por otro proceso.
  const db1 = makeCronDb(rows, { failClaimFor: new Set([rows[1].id]) });
  const sent = [];
  const res1 = await runAlertsEscalation(req(), {
    env,
    nowMs,
    adminClient: db1,
    sendTelegram: async (topic, lines) => {
      sent.push({ topic, lines });
      return { sent: true };
    },
  });
  assert.equal(res1.status, 200);
  assert.deepEqual(await res1.json(), { ok: true, checked: 2, escalated: 1 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].topic, "alertas");
  assert.match(sent[0].lines.join("\n"), /SFG-10/);
  assert.doesNotMatch(sent[0].lines.join("\n"), /Consulta/);

  // 2) Si Telegram falla, revierte escalation_count y devuelve 502.
  const db2 = makeCronDb([rows[0]]);
  const res2 = await runAlertsEscalation(req(), {
    env,
    nowMs,
    adminClient: db2,
    sendTelegram: async () => ({ sent: false, reason: "http_error", status: 500 }),
  });
  assert.equal(res2.status, 502);
  assert.ok(db2.updates.some((u) => u.patch.escalation_count === 1));
  assert.ok(db2.updates.some((u) => u.rollback && u.patch.escalation_count === 0));
});

test("/api/panel/alerts bloquea anónimo, socio, entrenador y admin sin 2FA", async () => {
  for (const user of [
    null,
    { id: "u1", role: "member", mfa: "not_required" },
    { id: "u2", role: "trainer", mfa: "ok" },
    { id: "u4", role: "admin", mfa: "enroll" },
    { id: "u5", role: "superadmin", mfa: "verify" },
  ]) {
    globalThis.__alertsUser = user;
    const res = await panelAlerts.GET(new Request("https://gym.test/api/panel/alerts"));
    assert.equal(res.status, 403, `rol ${user?.role ?? "anon"} (${user?.mfa}) debe ser 403`);
  }
});

test("/api/panel/alerts oculta campos de escalación al cajero y valida PATCH", async () => {
  const sampleRow = {
    id: "33333333-3333-4333-8333-333333333333",
    kind: "order_new",
    title: "Pedido SFG-99",
    summary: "Plan mensual",
    actor_label: "Carlos",
    contact_hint: "8888-1111",
    amount_nio: 650,
    target_path: "/panel/ventas/online",
    created_at: "2026-12-17T19:50:00.000Z",
    escalation_count: 3,
    last_escalated_at: "2026-12-17T19:55:00.000Z",
  };
  let selectedCols = "";
  let rpcCall = null;
  globalThis.__alertsDb = {
    from() {
      return {
        select(cols) {
          selectedCols = cols;
          const q = {
            is: () => q,
            not: () => q,
            order: () => q,
            limit: async () => ({ data: [sampleRow], error: null }),
          };
          return q;
        },
      };
    },
    rpc: async (name, args) => {
      rpcCall = { name, args };
      return {
        data: {
          id: sampleRow.id,
          already: false,
          reviewed_at: "2026-12-17T19:56:00.000Z",
          reviewed_by_name: "Sofía López",
          response_seconds: 360,
        },
        error: null,
      };
    },
  };

  // Cajero con 2FA: ni la consulta ni el JSON incluyen escalación.
  globalThis.__alertsUser = { id: "c1", role: "cashier", mfa: "ok" };
  const getCashier = await panelAlerts.GET(
    new Request("https://gym.test/api/panel/alerts?include=recent"),
  );
  assert.equal(getCashier.status, 200);
  assert.doesNotMatch(selectedCols, /escalation/);
  const cashierBody = await getCashier.json();
  assert.equal(cashierBody.alerts.length, 1);
  assert.equal("escalationCount" in cashierBody.alerts[0], false);
  assert.equal("lastEscalatedAt" in cashierBody.alerts[0], false);
  assert.equal("recent" in cashierBody, false);

  // Admin con 2FA: sí recibe metadatos de escalación e historial si pide include=recent.
  globalThis.__alertsUser = { id: "a1", role: "admin", mfa: "ok" };
  const getAdmin = await panelAlerts.GET(
    new Request("https://gym.test/api/panel/alerts?include=recent"),
  );
  assert.equal(getAdmin.status, 200);
  const adminBody = await getAdmin.json();
  assert.equal(adminBody.alerts[0].escalationCount, 3);
  assert.equal(adminBody.recent.length, 1);

  // PATCH inválido -> 422; válido -> llama operational_alert_review.
  globalThis.__alertsUser = { id: "c1", role: "cashier", mfa: "ok" };
  const badPatch = await panelAlerts.PATCH(
    new Request("https://gym.test/api/panel/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "no-uuid" }),
    }),
  );
  assert.equal(badPatch.status, 422);

  const okPatch = await panelAlerts.PATCH(
    new Request("https://gym.test/api/panel/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: sampleRow.id }),
    }),
  );
  assert.equal(okPatch.status, 200);
  assert.deepEqual(rpcCall, {
    name: "operational_alert_review",
    args: { p_id: sampleRow.id },
  });
  const patchBody = await okPatch.json();
  assert.equal(patchBody.ok, true);
  assert.equal(patchBody.responseSeconds, 360);
  assert.equal("reviewedByName" in patchBody, false);
});
