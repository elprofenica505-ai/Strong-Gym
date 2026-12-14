import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../src/app/api/monitoring-test/route.ts";

const originalEnvironment = process.env.VERCEL_ENV;

function request(headers = {}) {
  return new Request("https://strong-gym-preview.example/api/monitoring-test", {
    method: "POST",
    headers,
  });
}

test("monitoring test endpoint is hidden outside Vercel Preview", async () => {
  process.env.VERCEL_ENV = "production";
  const response = await POST(request({ "x-strong-gym-monitoring-test": "confirm" }));
  assert.equal(response.status, 404);
});

test("monitoring test endpoint requires an explicit header in Preview", async () => {
  process.env.VERCEL_ENV = "preview";
  const response = await POST(request());
  assert.equal(response.status, 404);
});

test("monitoring test endpoint rejects cross-origin requests", async () => {
  process.env.VERCEL_ENV = "preview";
  const response = await POST(request({
    origin: "https://attacker.example",
    host: "strong-gym-preview.example",
    "x-strong-gym-monitoring-test": "confirm",
  }));
  assert.equal(response.status, 404);
});

test("monitoring test endpoint returns a deliberate 500 only in Preview", async () => {
  process.env.VERCEL_ENV = "preview";
  const response = await POST(request({ "x-strong-gym-monitoring-test": "confirm" }));
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Intentional Preview-only monitoring test",
  });
});

test.after(() => {
  if (originalEnvironment === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = originalEnvironment;
});
