import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const notifyScript = fileURLToPath(new URL("../scripts/notify.mjs", import.meta.url));

async function startReceiver({ status = 200, responseBody = '{"ok":true}' } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      requests.push({
        method: req.method,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      res.writeHead(status, { "content-type": "application/json" });
      res.end(responseBody);
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return {
    requests,
    url: `http://127.0.0.1:${address.port}/test-hook`,
    close: () => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())),
  };
}

function runNotify(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [notifyScript], {
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("la prueba manual manda un mensaje de prueba genérico, no una falsa alerta de fallo", async () => {
  const receiver = await startReceiver();
  try {
    const result = await runNotify({
      ALERT_TEST_MODE: "true",
      ALERT_WEBHOOK_URL: receiver.url,
      ALERT_CHANNEL: "generic",
      ALERT_JOB: "Prueba manual de conexión",
    });
    assert.equal(result.code, 0, result.stderr);
    assert.equal(receiver.requests.length, 1);
    const message = JSON.parse(receiver.requests[0].body).text;
    assert.match(message, /PRUEBA DE ALERTA/);
    assert.match(message, /no representa un fallo del CI/i);
    assert.doesNotMatch(message, /CI FALLIDO/);
  } finally {
    await receiver.close();
  }
});

test("el canal Telegram recibe chat_id y texto de prueba", async () => {
  const receiver = await startReceiver();
  try {
    const result = await runNotify({
      ALERT_TEST_MODE: "true",
      ALERT_WEBHOOK_URL: receiver.url,
      ALERT_CHANNEL: "telegram",
      TELEGRAM_CHAT_ID: "test-chat-id",
    });
    assert.equal(result.code, 0, result.stderr);
    assert.equal(receiver.requests.length, 1);
    const payload = JSON.parse(receiver.requests[0].body);
    assert.equal(payload.chat_id, "test-chat-id");
    assert.match(payload.text, /PRUEBA DE ALERTA/);
    assert.equal(payload.parse_mode, undefined);
  } finally {
    await receiver.close();
  }
});

test("una falla de producción de Vercel tiene un mensaje propio", async () => {
  const receiver = await startReceiver();
  try {
    const result = await runNotify({
      ALERT_SOURCE: "vercel",
      ALERT_STATE: "failed",
      ALERT_WEBHOOK_URL: receiver.url,
      ALERT_CHANNEL: "generic",
      ALERT_JOB: "Producción",
      ALERT_DETAIL: "https://strong-gym.example.vercel.app",
    });
    assert.equal(result.code, 0, result.stderr);
    const message = JSON.parse(receiver.requests[0].body).text;
    assert.match(message, /DESPLIEGUE VERCEL FALLIDO/);
    assert.match(message, /Producción/);
    assert.match(message, /https:\/\/strong-gym\.example\.vercel\.app/);
    assert.doesNotMatch(message, /CI FALLIDO/);
  } finally {
    await receiver.close();
  }
});

test("Supabase comunica tanto caída como recuperación", async () => {
  const receiver = await startReceiver();
  try {
    for (const [state, expected] of [
      ["down", /PROBLEMA EN SUPABASE/],
      ["recovered", /SUPABASE RECUPERADO/],
    ]) {
      const result = await runNotify({
        ALERT_SOURCE: "supabase",
        ALERT_STATE: state,
        ALERT_DETAIL: "REST/DB: HTTP 503",
        ALERT_WEBHOOK_URL: receiver.url,
        ALERT_CHANNEL: "generic",
        ALERT_JOB: "Auth, REST/DB y Realtime",
      });
      assert.equal(result.code, 0, result.stderr);
      const message = JSON.parse(receiver.requests.at(-1).body).text;
      assert.match(message, expected);
      assert.match(message, /REST\/DB: HTTP 503/);
    }
    assert.equal(receiver.requests.length, 2);
  } finally {
    await receiver.close();
  }
});

test("la prueba manual falla con claridad si falta el webhook", async () => {
  const result = await runNotify({
    ALERT_TEST_MODE: "true",
    ALERT_WEBHOOK_URL: "",
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /ALERT_WEBHOOK_URL no configurado/);
});

test("una alerta normal de CI falla en vez de quedar verde si falta ALERT_WEBHOOK_URL", async () => {
  const result = await runNotify({
    ALERT_SOURCE: "ci",
    ALERT_WEBHOOK_URL: "",
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /ALERT_WEBHOOK_URL no configurado/);
});

test("CI envía un aviso ante fallo y solo reporta éxito si el webhook responde", async () => {
  const receiver = await startReceiver();
  try {
    const result = await runNotify({
      ALERT_SOURCE: "ci",
      ALERT_WEBHOOK_URL: receiver.url,
      ALERT_CHANNEL: "generic",
      ALERT_JOB: "Base de datos, concurrencia y build",
      GITHUB_REPOSITORY: "Strong-Gym",
      GITHUB_RUN_ID: "12345",
      GITHUB_REF_NAME: "test-branch",
    });
    assert.equal(result.code, 0, result.stderr);
    assert.equal(receiver.requests.length, 1);
    const message = JSON.parse(receiver.requests[0].body).text;
    assert.match(message, /CI FALLIDO/);
    assert.match(message, /Base de datos, concurrencia y build/);
    assert.match(message, /test-branch/);
    assert.doesNotMatch(message, /TOKEN|password|@/i);
  } finally {
    await receiver.close();
  }
});

test("Telegram debe confirmar el mensaje aunque responda HTTP 200", async () => {
  const receiver = await startReceiver({ responseBody: '{"ok":false,"description":"bad chat"}' });
  try {
    const result = await runNotify({
      ALERT_TEST_MODE: "true",
      ALERT_WEBHOOK_URL: receiver.url,
      ALERT_CHANNEL: "telegram",
      TELEGRAM_CHAT_ID: "test-chat-id",
    });
    assert.equal(result.code, 1);
    assert.match(result.stderr, /no confirmada por Telegram/);
  } finally {
    await receiver.close();
  }
});

test("la prueba manual de Telegram falla si falta TELEGRAM_CHAT_ID", async () => {
  const result = await runNotify({
    ALERT_TEST_MODE: "true",
    ALERT_WEBHOOK_URL: "http://127.0.0.1:1/unused",
    ALERT_CHANNEL: "telegram",
    TELEGRAM_CHAT_ID: "",
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /TELEGRAM_CHAT_ID no configurado/);
});
