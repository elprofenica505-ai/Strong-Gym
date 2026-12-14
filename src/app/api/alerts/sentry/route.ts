import { createHmac, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_CLOCK_SKEW_SECONDS = 5 * 60;
const TELEGRAM_TIMEOUT_MS = 8_000;
const NOTIFY_ACTIONS = new Set(["created", "regressed", "unresolved"]);

type SentryIssue = {
  title?: unknown;
  shortId?: unknown;
  permalink?: unknown;
  count?: unknown;
};

type SentryWebhookPayload = {
  action?: unknown;
  data?: { issue?: SentryIssue };
};

function isSafeSignature(signature: string, expected: Buffer) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifySentryWebhook({
  body,
  signature,
  timestamp,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
}: {
  body: string;
  signature: string;
  timestamp: string;
  secret: string;
  nowSeconds?: number;
}) {
  if (!secret || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  const sentAt = Number(timestamp);
  if (!Number.isSafeInteger(sentAt) || Math.abs(nowSeconds - sentAt) > MAX_CLOCK_SKEW_SECONDS) return false;

  const expected = createHmac("sha256", secret).update(body, "utf8").digest();
  return isSafeSignature(signature, expected);
}

function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, maxLength);
}

function safeSentryLink(value: unknown) {
  const link = cleanText(value, 500);
  try {
    const url = new URL(link);
    if (url.protocol === "https:" && (url.hostname === "sentry.io" || url.hostname.endsWith(".sentry.io"))) {
      return url.toString();
    }
  } catch {
    // No se envían enlaces que no sean URLs HTTPS de Sentry.
  }
  return "";
}

export function buildSentryTelegramMessage(payload: SentryWebhookPayload) {
  const issue = payload.data?.issue;
  if (!issue) return null;

  const title = cleanText(issue.title, 180) || cleanText(issue.shortId, 80) || "Error sin título";
  const shortId = cleanText(issue.shortId, 80);
  const count = typeof issue.count === "number" && Number.isFinite(issue.count) && issue.count >= 0
    ? Math.floor(issue.count)
    : null;
  const link = safeSentryLink(issue.permalink);

  return [
    "🚨 Strong Gym — Error en producción",
    `Problema: ${title}`,
    ...(shortId && shortId !== title ? [`ID: ${shortId}`] : []),
    ...(count !== null ? [`Ocurrencias: ${count}`] : []),
    ...(link ? [`Ver en Sentry: ${link}`] : []),
  ].join("\n");
}

function json(body: Record<string, unknown>, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const secret = process.env.SENTRY_WEBHOOK_SECRET;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!secret || !botToken || !chatId) return json({ error: "ALERTS_NOT_CONFIGURED" }, 503);

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  }

  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);

  const signature = request.headers.get("sentry-hook-signature") ?? "";
  const timestamp = request.headers.get("sentry-hook-timestamp") ?? "";
  if (!verifySentryWebhook({ body, signature, timestamp, secret })) {
    return json({ error: "INVALID_SIGNATURE" }, 401);
  }

  let payload: SentryWebhookPayload;
  try {
    payload = JSON.parse(body) as SentryWebhookPayload;
  } catch {
    return json({ error: "INVALID_JSON" }, 400);
  }

  const action = cleanText(payload.action, 40).toLowerCase();
  if (!NOTIFY_ACTIONS.has(action)) return json({ ok: true, ignored: true }, 200);

  const message = buildSentryTelegramMessage(payload);
  if (!message) return json({ ok: true, ignored: true }, 200);

  let telegramResponse: Response;
  try {
    telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message }),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
    });
  } catch {
    return json({ error: "TELEGRAM_UNAVAILABLE" }, 502);
  }

  if (!telegramResponse.ok) return json({ error: "TELEGRAM_REJECTED_MESSAGE" }, 502);
  let telegramResult: { ok?: unknown } | null = null;
  try {
    telegramResult = await telegramResponse.json() as { ok?: unknown };
  } catch {
    // Un HTTP 200 sin confirmación del Bot API no demuestra entrega.
  }
  if (telegramResult?.ok !== true) return json({ error: "TELEGRAM_UNCONFIRMED" }, 502);
  return json({ ok: true }, 200);
}
