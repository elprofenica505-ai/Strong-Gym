// scripts/notify.mjs
// Envía una ALERTA de CI fallida al canal del usuario, para que se entere
// BEFORE que un socio, cliente o cualquiera lo vea roto en producción.
//
// Configuración (secretos de GitHub Actions, en el repo > Settings > Secrets):
//   ALERT_WEBHOOK_URL   (requerido)  URL del webhook del canal
//   ALERT_CHANNEL       (opcional)   slack | discord | telegram | generic
//   TELEGRAM_CHAT_ID   (solo telegram)
//
// Ejemplos de ALERT_WEBHOOK_URL:
//   Slack:      https://hooks.slack.com/services/XXX/YYY/ZZZ
//   Discord:    https://discord.com/api/webhooks/XXX/YYY
//   Telegram:   https://api.telegram.org/bot<TOKEN>/sendMessage

const testMode = process.env.ALERT_TEST_MODE === "true";
const url = process.env.ALERT_WEBHOOK_URL;
if (!url) {
  if (testMode) {
    console.error("ALERT_WEBHOOK_URL no configurado: no se puede enviar la prueba manual.");
    process.exit(1);
  }
  console.log("ALERT_WEBHOOK_URL no configurado: omitiendo alerta (el CI ya queda marcado en rojo).");
  process.exit(0);
}

const channel = (process.env.ALERT_CHANNEL || "generic").toLowerCase();
const repo = process.env.GITHUB_REPOSITORY || "Strong-Gym";
const runId = process.env.GITHUB_RUN_ID || "?";
const server = process.env.GITHUB_SERVER_URL || "https://github.com";
const runUrl = `${server}/${repo}/actions/runs/${runId}`;
const ref = process.env.GITHUB_REF_NAME || (process.env.GITHUB_REF || "n/d");
const actor = process.env.GITHUB_ACTOR || "unknown";
const job = process.env.ALERT_JOB || "CI";

const msg = testMode
  ? [
      `🧪 Strong-Gym — PRUEBA DE ALERTA`,
      `Este mensaje confirma la conexión; no representa un fallo del CI.`,
      `Job: ${job}`,
      `Rama: ${ref}`,
      `Ver: ${runUrl}`,
    ].join("\n")
  : [
      `🚨 Strong-Gym — CI FALLIDO`,
      `Job: ${job}`,
      `Rama: ${ref}`,
      `Autor: ${actor}`,
      `Ver: ${runUrl}`,
    ].join("\n");

let body;
if (channel === "telegram") {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!chatId) {
    console.error("TELEGRAM_CHAT_ID no configurado.");
    process.exit(1);
  }
  body = JSON.stringify({ chat_id: chatId, text: msg, parse_mode: "Markdown" });
} else {
  // Slack, Discord y webhooks genéricos aceptan { text }
  body = JSON.stringify({ text: msg });
}

const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body,
});

if (!res.ok) {
  const txt = await res.text().catch(() => "");
  console.error(`Alerta no enviada (HTTP ${res.status}): ${txt}`);
  process.exit(1);
}
console.log(`Alerta enviada OK a ${channel} (HTTP ${res.status})`);
