import assert from "node:assert/strict";
import test from "node:test";
import {
  getApiFailureContext,
  isExpectedAbort,
  isUnexpectedApiStatus,
} from "../src/lib/monitoring/api-failure.ts";

test("clasifica solo errores de la API del mismo origen", () => {
  assert.deepEqual(
    getApiFailureContext("/api/admin/clients/cliente-123?private=secret", "https://gym.example", "post"),
    { surface: "admin/clients", method: "POST" },
  );
  assert.deepEqual(
    getApiFailureContext("/api/checkout/pago", "https://gym.example", "POST"),
    { surface: "checkout/pago", method: "POST" },
  );
  assert.equal(getApiFailureContext("https://other.example/api/bookings", "https://gym.example"), null);
  assert.equal(getApiFailureContext("/panel/operacion", "https://gym.example"), null);
  assert.equal(getApiFailureContext("/api/alerts/sentry", "https://gym.example", "POST"), null);
});

test("las etiquetas no conservan IDs ni query strings de URLs", () => {
  const context = getApiFailureContext(
    "/api/admin/finance/movements/cliente-123?email=private@example.com",
    "https://gym.example",
    "GET",
  );
  assert.deepEqual(context, { surface: "admin/finance", method: "GET" });
  assert.doesNotMatch(JSON.stringify(context), /cliente-123|private|email/);
});

test("solo 5xx y errores de red inesperados se convierten en alertas", () => {
  for (const status of [500, 502, 503, 599]) assert.equal(isUnexpectedApiStatus(status), true);
  for (const status of [200, 400, 401, 403, 404, 409, 422, 429, 600]) {
    assert.equal(isUnexpectedApiStatus(status), false);
  }
  assert.equal(isExpectedAbort({ name: "AbortError" }), true);
  assert.equal(isExpectedAbort({ name: "TypeError" }), false);
  assert.equal(isExpectedAbort(new Error("offline")), false);
});
