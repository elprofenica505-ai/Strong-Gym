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
const source = (process.env.ALERT_SOURCE || "ci").toLowerCase();
const url = process.env.ALERT_WEBHOOK_URL;
if (!url) {
  // No marcar el job de alerta como exitoso si no hay canal. Antes, el CI
  // normal salía con código 0 y ocultaba que no se había enviado nada.
  console.error("ALERT_WEBHOOK_URL no configurado: la alerta no se pudo enviar.");
  process.exit(1);
}

const channel = (process.env.ALERT_CHANNEL || "generic").toLowerCase();
if (!["slack", "discord", "telegram", "generic"].includes(channel)) {
  console.error("ALERT_CHANNEL no es válido; no se envió la alerta.");
  process.exit(1);
}
const repo = process.env.GITHUB_REPOSITORY || "Strong-Gym";
const runId = process.env.GITHUB_RUN_ID || "?";
const server = process.env.GITHUB_SERVER_URL || "https://github.com";
const runUrl = `${server}/${repo}/actions/runs/${runId}`;
const ref = process.env.GITHUB_REF_NAME || (process.env.GITHUB_REF || "n/d");
const actor = process.env.GITHUB_ACTOR || "unknown";
const job = process.env.ALERT_JOB || "CI";

const detail = (process.env.ALERT_DETAIL || "").replace(/[\r\n]+/g, " ").slice(0, 500);
const alertState = (process.env.ALERT_STATE || "failure").toLowerCase();
const msg = testMode
  ? [
      `🧪 Strong-Gym — PRUEBA DE ALERTA`,
      `Este mensaje confirma la conexión; no representa un fallo del CI.`,
      `Job: ${job}`,
      `Rama: ${ref}`,
      `Ver: ${runUrl}`,
    ].join("\n")
  : source === "vercel"
    ? [
        `🚨 Strong-Gym — DESPLIEGUE VERCEL FALLIDO`,
        `Entorno: ${job}`,
        `Rama: ${ref}`,
        ...(detail ? [`Deployment: ${detail}`] : []),
        `Ver: ${runUrl}`,
      ].join("\n")
    : source === "supabase"
      ? [
          alertState === "recovered"
            ? `✅ Strong-Gym — SUPABASE RECUPERADO`
            : `🚨 Strong-Gym — PROBLEMA EN SUPABASE`,
          `Servicios: ${job}`,
          ...(detail ? [`Detalle: ${detail}`] : []),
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
  body = JSON.stringify({ chat_id: chatId, text: msg });
} else {
  // Slack, Discord y webhooks genéricos aceptan { text }
  body = JSON.stringify({ text: msg });
}

let res;
try {
  res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
} catch {
  // No imprimir la URL: en Telegram contiene el token del bot.
  console.error("Alerta no enviada: no se pudo conectar con el webhook.");
  process.exit(1);
}

if (!res.ok) {
  console.error(`Alerta no enviada: el webhook respondió HTTP ${res.status}.`);
  process.exit(1);
}

if (channel === "telegram") {
  let telegramResult;
  try {
    telegramResult = await res.json();
  } catch {
    telegramResult = null;
  }
  if (!telegramResult || telegramResult.ok !== true) {
    console.error("Alerta no confirmada por Telegram; revisa el chat y el bot configurados.");
    process.exit(1);
  }
}

console.log(`Alerta enviada OK a ${channel} (HTTP ${res.status})`);
