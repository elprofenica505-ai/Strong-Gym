import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  buildSentryTelegramMessage,
  POST,
  verifySentryWebhook,
} from "../src/app/api/alerts/sentry/route.ts";

const nowSeconds = Math.floor(Date.now() / 1000);
const secret = "test-sentry-client-secret";

function signatureFor(body, timestamp = String(nowSeconds), signingSecret = secret) {
  return createHmac("sha256", signingSecret).update(body, "utf8").digest("hex");
}

function withEnv(values, callback) {
  const previous = new Map(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
  return Promise.resolve()
    .then(callback)
    .finally(() => {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test("valida la firma HMAC y rechaza contenido alterado o timestamp vencido", () => {
  const body = JSON.stringify({ action: "created" });
  const signature = signatureFor(body);
  assert.equal(verifySentryWebhook({ body, signature, timestamp: String(nowSeconds), secret, nowSeconds }), true);
  assert.equal(verifySentryWebhook({ body: `${body} `, signature, timestamp: String(nowSeconds), secret, nowSeconds }), false);
  assert.equal(verifySentryWebhook({ body, signature, timestamp: String(nowSeconds - 301), secret, nowSeconds }), false);
  assert.equal(verifySentryWebhook({ body, signature, timestamp: String(nowSeconds + 301), secret, nowSeconds }), false);
});

test("el mensaje usa sólo título, id, ocurrencias y enlace seguro; no adjunta datos del evento", () => {
  const message = buildSentryTelegramMessage({
    action: "created",
    data: {
      issue: {
        title: "TypeError: Cannot read property",
        shortId: "STRONG-GYM-7",
        count: 4,
        permalink: "https://strong-gym.sentry.io/issues/123",
        culprit: "/checkout?email=private@example.com",
      },
      event: { message: "PII secret" },
    },
  });

  assert.match(message, /TypeError: Cannot read property/);
  assert.match(message, /STRONG-GYM-7/);
  assert.match(message, /Ocurrencias: 4/);
  assert.match(message, /https:\/\/strong-gym\.sentry\.io\/issues\/123/);
  assert.doesNotMatch(message, /private@example\.com|PII secret|culprit/);
});

test("webhook firmado reenvía a Telegram y no registra secretos en la respuesta", async () => {
  const body = JSON.stringify({
    action: "created",
    data: { issue: { title: "Error nuevo", shortId: "SG-1", permalink: "https://strong-gym.sentry.io/issues/1" } },
  });
  const originalFetch = globalThis.fetch;
  let sentRequest;
  globalThis.fetch = async (url, init) => {
    sentRequest = { url: String(url), init };
    return new Response('{"ok":true}', { status: 200 });
  };

  try {
    await withEnv({
      SENTRY_WEBHOOK_SECRET: secret,
      TELEGRAM_BOT_TOKEN: "test-bot-token",
      TELEGRAM_CHAT_ID: "test-chat-id",
    }, async () => {
      const request = new Request("https://stronggym.example/api/alerts/sentry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sentry-hook-signature": signatureFor(body),
          "sentry-hook-timestamp": String(nowSeconds),
        },
        body,
      });
      const response = await POST(request);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true });
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(sentRequest.url, "https://api.telegram.org/bottest-bot-token/sendMessage");
  const telegramPayload = JSON.parse(sentRequest.init.body);
  assert.equal(telegramPayload.chat_id, "test-chat-id");
  assert.match(telegramPayload.text, /Error nuevo/);
  assert.equal(telegramPayload.parse_mode, undefined);
});

test("no confirma la entrega si Telegram responde HTTP 200 con ok=false", async () => {
  const body = JSON.stringify({
    action: "created",
    data: { issue: { title: "Error nuevo", shortId: "SG-2" } },
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"ok":false,"description":"bad chat"}', { status: 200 });

  try {
    await withEnv({
      SENTRY_WEBHOOK_SECRET: secret,
      TELEGRAM_BOT_TOKEN: "test-bot-token",
      TELEGRAM_CHAT_ID: "test-chat-id",
    }, async () => {
      const response = await POST(new Request("https://stronggym.example/api/alerts/sentry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sentry-hook-signature": signatureFor(body),
          "sentry-hook-timestamp": String(nowSeconds),
        },
        body,
      }));
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "TELEGRAM_UNCONFIRMED" });
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rechaza webhook sin firma válida y no llama a Telegram", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}", { status: 200 });
  };

  try {
    await withEnv({
      SENTRY_WEBHOOK_SECRET: secret,
      TELEGRAM_BOT_TOKEN: "test-bot-token",
      TELEGRAM_CHAT_ID: "test-chat-id",
    }, async () => {
      const response = await POST(new Request("https://stronggym.example/api/alerts/sentry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sentry-hook-signature": "0".repeat(64),
          "sentry-hook-timestamp": String(nowSeconds),
        },
        body: "{}",
      }));
      assert.equal(response.status, 401);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(called, false);
});

test("ignora acciones de Sentry distintas de creación, regresión o reapertura", async () => {
  const body = JSON.stringify({ action: "resolved", data: { issue: { title: "Error resuelto" } } });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}", { status: 200 });
  };

  try {
    await withEnv({
      SENTRY_WEBHOOK_SECRET: secret,
      TELEGRAM_BOT_TOKEN: "test-bot-token",
      TELEGRAM_CHAT_ID: "test-chat-id",
    }, async () => {
      const response = await POST(new Request("https://stronggym.example/api/alerts/sentry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sentry-hook-signature": signatureFor(body),
          "sentry-hook-timestamp": String(nowSeconds),
        },
        body,
      }));
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true, ignored: true });
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(called, false);
});
