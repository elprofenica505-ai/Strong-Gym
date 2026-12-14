import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  alertTransition,
  checkSupabase,
  monitorOnce,
} from "../scripts/monitor-supabase.mjs";

function fakeClientFactory(status = "SUBSCRIBED") {
  return () => ({
    channel() {
      return {
        subscribe(callback) {
          queueMicrotask(() => callback(status));
          return this;
        },
      };
    },
    async removeChannel() {},
  });
}

test("el chequeo consulta Auth, REST/DB y Realtime", async () => {
  const requests = [];
  const result = await checkSupabase({
    url: "https://gym.example.test",
    serviceRoleKey: "service-role-test-key",
    fetchImpl: async (url, init) => {
      requests.push({ url: String(url), headers: init.headers });
      return new Response("{}", { status: 200 });
    },
    clientFactory: fakeClientFactory(),
  });

  assert.equal(result.healthy, true);
  assert.deepEqual(result.checks.map((check) => check.name), ["Auth", "REST/DB", "Realtime"]);
  assert.deepEqual(requests.map((request) => new URL(request.url).pathname), [
    "/auth/v1/health",
    "/rest/v1/",
  ]);
  assert.equal(requests[0].headers.apikey, "service-role-test-key");
  assert.equal(requests[0].headers.Authorization, "Bearer service-role-test-key");
});

test("marca caído REST/DB y falla si Realtime no llega a suscribirse", async () => {
  const result = await checkSupabase({
    url: "https://gym.example.test",
    serviceRoleKey: "service-role-test-key",
    fetchImpl: async (url) => new Response("{}", {
      status: new URL(url).pathname === "/rest/v1/" ? 503 : 200,
    }),
    clientFactory: fakeClientFactory("CHANNEL_ERROR"),
    timeoutMs: 50,
  });

  assert.equal(result.healthy, false);
  assert.equal(result.checks.find((check) => check.name === "REST/DB").ok, false);
  assert.equal(result.checks.find((check) => check.name === "Realtime").ok, false);
});

test("sin URL o service role reporta configuración incompleta", async () => {
  const result = await checkSupabase({ url: "", serviceRoleKey: "" });
  assert.equal(result.healthy, false);
  assert.match(result.checks[0].detail, /SUPABASE_URL o SUPABASE_SERVICE_ROLE/);
});

test("sólo alerta una vez al caer y otra al recuperarse", async () => {
  const directory = await mkdtemp(join(tmpdir(), "supabase-monitor-"));
  const stateFile = join(directory, "state.json");
  const sent = [];
  let healthy = true;
  const check = async () => ({
    healthy,
    checks: healthy
      ? [{ name: "REST/DB", ok: true, detail: "REST/DB: HTTP 200" }]
      : [{ name: "REST/DB", ok: false, detail: "REST/DB: HTTP 503" }],
  });
  const notify = async (message) => { sent.push(message); };

  try {
    const first = await monitorOnce({ stateFile, check, notify });
    assert.equal(first.transition, null);
    assert.equal((await readFile(stateFile, "utf8")).includes('"healthy"'), true);
    assert.equal(sent.length, 0);

    healthy = false;
    const down = await monitorOnce({ stateFile, check, notify });
    assert.equal(down.transition, "down");
    assert.equal(sent[0].sourceState, "down");

    const stillDown = await monitorOnce({ stateFile, check, notify });
    assert.equal(stillDown.transition, null);
    assert.equal(sent.length, 1);

    healthy = true;
    const recovered = await monitorOnce({ stateFile, check, notify });
    assert.equal(recovered.transition, "recovered");
    assert.equal(sent[1].sourceState, "recovered");
    assert.equal(sent.length, 2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("transiciones de estado no repiten el mismo aviso", () => {
  assert.equal(alertTransition(null, "healthy"), null);
  assert.equal(alertTransition(null, "down"), "down");
  assert.equal(alertTransition("healthy", "down"), "down");
  assert.equal(alertTransition("down", "down"), null);
  assert.equal(alertTransition("down", "healthy"), "recovered");
  assert.equal(alertTransition("healthy", "healthy"), null);
});
