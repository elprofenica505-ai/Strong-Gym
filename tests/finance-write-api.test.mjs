import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";
import { rateLimitStub } from "./helpers/rate-limit-stub.mjs";
const id = "11111111-1111-4111-8111-111111111111";
const productId = "22222222-2222-4222-8222-222222222222";
const productReceiptId = "33333333-3333-4333-8333-333333333333";
const intent = {
  kind: "service_income",
  clientId: id,
  requestId: id,
  amount: 100,
  currency: "NIO",
  method: "efectivo",
  account: "caja-nio",
  concept: "Servicio EJEMPLO",
  fx: 36.7244,
};
const load = createLoader({
  "@/lib/security/rate-limit": rateLimitStub,
  "@/lib/data/queries":
    "export const getCurrentUser=async()=>globalThis.__financeUser;",
  "@/lib/supabase/env": "export const isSupabaseConfigured=true;export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=false;",
  "@/lib/supabase/server":
    "export const getSupabaseServerClient=async()=>globalThis.__financeWriteDb;",
});
const { GET, POST } = await load("app/api/admin/finance/route.ts");
let calls = [];
function setup(role = "cashier", result = { data: id, error: null }) {
  calls = [];
  globalThis.__financeUser = role ? { id, role, mfa: "ok" } : null;
  globalThis.__financeWriteDb = {
    rpc(name, args) {
      calls.push({ name, args });
      return {
        abortSignal(signal) {
          assert.ok(signal instanceof AbortSignal);
          return Promise.resolve(result);
        },
      };
    },
  };
}
function req(body = intent, headers = {}) {
  return new Request("https://gym.example/api/admin/finance", {
    method: "POST",
    headers: {
      origin: "https://gym.example",
      host: "gym.example",
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
for (const role of [null, "member", "coach"])
  test(`finanzas API rechaza ${role ?? "anónimo"} antes de DB`, async () => {
    setup(role);
    assert.equal((await POST(req())).status, 403);
    assert.equal(
      (await GET(new Request("https://gym.example/api/admin/finance"))).status,
      403,
    );
    assert.equal(calls.length, 0);
  });
for (const role of ["admin", "cashier"])
  test(`finanzas ${role}: un RPC atómico, misma referencia y FX explícito NIO`, async () => {
    setup(role);
    const r = await POST(req());
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await r.json(), { id });
    assert.deepEqual(calls, [
      {
        name: "finance_record_movement",
        args: {
          p_request: id,
          p_kind: "service_income",
          p_client: id,
          p_amount: 100,
          p_currency: "NIO",
          p_method: "efectivo",
          p_account: "caja-nio",
          p_concept: "Servicio EJEMPLO",
          p_fx: 36.7244,
          p_category: null,
        },
      },
    ]);
  });
test("cobro con productos usa el RPC atómico y devuelve todos los comprobantes", async () => {
  const checkoutResult = {
    id,
    transactionIds: [id, productReceiptId],
    receipts: [
      { id, label: "Servicio EJEMPLO", amount: 100 },
      { id: productReceiptId, label: "Venta: Agua EJEMPLO x2", amount: 30 },
    ],
    serviceTransactionId: id,
    serviceAmount: 100,
    productsTotal: 30,
    total: 130,
    currency: "NIO",
  };
  setup("cashier", { data: checkoutResult, error: null });
  const response = await POST(
    req({
      ...intent,
      items: [{ product: productId, qty: 2, unitPrice: 15 }],
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), checkoutResult);
  assert.deepEqual(calls, [
    {
      name: "finance_record_checkout",
      args: {
        p_request: id,
        p_client: id,
        p_service_amount: 100,
        p_service_concept: "Servicio EJEMPLO",
        p_currency: "NIO",
        p_method: "efectivo",
        p_account: "caja-nio",
        p_fx: 36.7244,
        p_items: [{ product: productId, qty: 2, unit_price: 15 }],
      },
    },
  ]);
});

test("venta solo de productos admite servicio en cero, pero no un cobro vacío o en USD", async () => {
  const checkoutResult = {
    id: productReceiptId,
    transactionIds: [productReceiptId],
    receipts: [
      { id: productReceiptId, label: "Venta: Agua EJEMPLO x1", amount: 15 },
    ],
    serviceTransactionId: null,
    serviceAmount: 0,
    productsTotal: 15,
    total: 15,
    currency: "NIO",
  };
  setup("cashier", { data: checkoutResult, error: null });
  const productOnly = {
    ...intent,
    amount: 0,
    concept: "Venta de productos",
    items: [{ product: productId, qty: 1, unitPrice: 15 }],
  };
  assert.equal((await POST(req(productOnly))).status, 200);
  assert.equal(calls[0].name, "finance_record_checkout");

  for (const body of [
    { ...intent, amount: 0 },
    { ...productOnly, currency: "USD" },
    {
      ...productOnly,
      items: [
        { product: productId, qty: 1, unitPrice: 15 },
        { product: productId, qty: 1, unitPrice: 15 },
      ],
    },
    {
      ...productOnly,
      items: [{ product: productId, qty: 0, unitPrice: 15 }],
    },
  ]) {
    setup();
    assert.equal((await POST(req(body))).status, 422);
    assert.equal(calls.length, 0);
  }
});

test("sin stock en el cobro combinado devuelve un error claro sin simular éxito", async () => {
  setup("cashier", {
    data: null,
    error: { message: "SIN_STOCK", code: "P0001" },
  });
  const response = await POST(
    req({
      ...intent,
      items: [{ product: productId, qty: 1, unitPrice: 15 }],
    }),
  );
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.match(body.error, /suficiente stock/);
  assert.ok(!body.id);
});

test("gasto no necesita cliente, categoría sí; no acepta actor/estado manipulados", async () => {
  setup();
  const { clientId, ...body } = intent;
  const expense = { ...body, kind: "expense", category: "alquiler" };
  assert.equal((await POST(req(expense))).status, 200);
  assert.equal(calls[0].args.p_client, null);
  assert.equal(calls[0].args.p_category, "alquiler");
  for (const extra of [
    { clientId: id },
    { createdBy: id },
    { status: "completed" },
    { direction: "income" },
  ]) {
    setup();
    assert.equal((await POST(req({ ...expense, ...extra }))).status, 422);
    assert.equal(calls.length, 0);
  }
});
for (const patch of [
  { amount: 0 },
  { amount: -1 },
  { amount: 1.001 },
  { amount: 100000000 },
  { currency: "EUR" },
  { fx: 0 },
  { fx: 36.12345 },
  { requestId: "bad" },
  { clientId: null },
  { concept: "x" },
  { account: "" },
  { method: "" },
  { fx: undefined },
])
  test(`API valida antes de SQL: ${JSON.stringify(patch)}`, async () => {
    setup();
    assert.equal((await POST(req({ ...intent, ...patch }))).status, 422);
    assert.equal(calls.length, 0);
  });
for (const headers of [
  { origin: "https://evil.example" },
  { origin: "null" },
  { "sec-fetch-site": "cross-site" },
])
  test(`origen rechazado ${JSON.stringify(headers)}`, async () => {
    setup();
    assert.equal((await POST(req(intent, headers))).status, 403);
    assert.equal(calls.length, 0);
  });
for (const [message, code, status] of [
  ["REQUEST_CONFLICT", "P0001", 409],
  ["INVALID_ACCOUNT", "P0001", 422],
  ["AUTH", "P0001", 403],
  ["SECRET_TABLE_VALUE", "42501", 503],
  ["missing", "PGRST202", 503],
  ["SECRET", "55P03", 503],
])
  test(`error ${message}: explícito sin éxito simulado ni filtrar detalles`, async () => {
    setup("cashier", { data: null, error: { message, code } });
    const r = await POST(req());
    assert.equal(r.status, status);
    const b = await r.json();
    assert.ok(!b.id && !b.ok);
    assert.ok(!JSON.stringify(b).includes("SECRET"));
    assert.match(b.code, /^FIN_/);
  });
test("respuesta SQL inválida no confirma cobro", async () => {
  setup("cashier", { data: null, error: null });
  assert.equal((await POST(req())).status, 503);
});
test("historial valida filtro y requiere filas completas", async () => {
  setup("cashier", { data: [], error: null });
  const r = await GET(
    new Request("https://gym.example/api/admin/finance?history=expense"),
  );
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), []);
  assert.deepEqual(calls[0], {
    name: "finance_recent_receipts",
    args: { p_kind: "expense", p_client: null },
  });
  for (const query of [
    "history=unknown",
    "history=service_income",
    "history=expense&client=" + id,
    "receipt=bad",
  ]) {
    setup();
    assert.equal(
      (await GET(new Request("https://gym.example/api/admin/finance?" + query)))
        .status,
      422,
    );
    assert.equal(calls.length, 0);
  }
  setup("cashier", { data: [{}], error: null });
  assert.equal(
    (
      await GET(
        new Request("https://gym.example/api/admin/finance?history=expense"),
      )
    ).status,
    503,
  );
});
test("sin Supabase responde 503 y jamás simula guardado", async () => {
  const { POST } = await createLoader({
    "@/lib/security/rate-limit": rateLimitStub,
    "@/lib/supabase/env": "export const isSupabaseConfigured=false;export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=true;",
    "@/lib/data/queries":
      'export const getCurrentUser=async()=>{throw Error("unexpected")};',
    "@/lib/supabase/server":
      'export const getSupabaseServerClient=async()=>{throw Error("unexpected")};',
  })("app/api/admin/finance/route.ts");
  assert.equal((await POST(req())).status, 503);
});

// Un UUID conocido y metadatos manipulados no sustituyen el rol de profiles.
for (const role of [null, "member", "coach", "owner", "ADMIN"])
  test(`finanzas: ${role ?? "anónimo"} no consulta recibos/historial ni escribe gastos`, async () => {
    setup(role);
    for (const query of [
      `receipt=${id}`,
      "history=expense",
      `history=service_income&client=${id}`,
    ]) {
      const r = await GET(new Request(`https://gym.example/api/admin/finance?${query}`));
      assert.equal(r.status, 403);
      assert.equal(r.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await r.json(), { error: "No tenés acceso a movimientos financieros." });
    }
    const { clientId, ...body } = intent;
    const r = await POST(req({ ...body, kind: "expense", category: "alquiler", role: "admin", createdBy: id }));
    assert.equal(r.status, 403);
    assert.equal(calls.length, 0);
  });
test("rol retirado entre envío y reintento: no vuelve a llamar al writer", async () => {
  setup("cashier");
  assert.equal((await POST(req())).status, 200);
  globalThis.__financeUser = { id, role: "member" };
  assert.equal((await POST(req())).status, 403);
  assert.equal(calls.length, 1);
});

const walkInOptions = {
  protocol: "service-v1",
  writes_enabled: true,
  finance_layout: "bank_accounts_split",
  methods: [{ id: "efectivo_nio", name_es: "Efectivo Córdobas", accepts_nio: true, accepts_usd: false }],
  accounts: [{ id: "caja_fuerte_nio", name: "Caja fuerte NIO", currency: "NIO" }],
  categories: [],
  plans: [
    {
      id: "pln_dia",
      name_es: "Pase del día",
      slug: "pase-del-dia",
      period: "session",
      price_nio: 60,
      access: "gym",
      duration_days: 1,
      validity_currency: "NIO",
      validity_amount: "60.00",
    },
  ],
};

function setupWalkIn(opts = walkInOptions, writeResult = { data: id, error: null }) {
  calls = [];
  globalThis.__financeUser = { id, role: "cashier", mfa: "ok" };
  globalThis.__financeWriteDb = {
    rpc(name, args) {
      calls.push({ name, args });
      return {
        abortSignal(signal) {
          assert.ok(signal instanceof AbortSignal);
          if (name === "finance_options") return Promise.resolve({ data: opts, error: null });
          return Promise.resolve(writeResult);
        },
      };
    },
  };
}

test("walk_in_income cobra pase del día sin ficha, valida tarifa oficial y envía p_client=null", async () => {
  setupWalkIn();
  const res = await POST(
    req({
      kind: "walk_in_income",
      requestId: id,
      amount: 60,
      currency: "NIO",
      method: "efectivo_nio",
      account: "caja_fuerte_nio",
      concept: "Pase del día (visitante sin ficha)",
      visitorName: "Carlos · prueba",
      cashReceived: 100,
      fx: 36.7,
    }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].name, "finance_options");
  assert.equal(calls[1].name, "finance_record_movement");
  assert.deepEqual(calls[1].args, {
    p_request: id,
    p_kind: "service_income",
    p_client: null,
    p_amount: 60,
    p_currency: "NIO",
    p_method: "efectivo_nio",
    p_account: "caja_fuerte_nio",
    p_concept: "Pase del día (visitante sin ficha) — Carlos · prueba",
    p_fx: 36.7,
    p_category: null,
    p_cash_received: 100,
  });
});

test("walk_in_income rechaza importe alterado, efectivo menor o turno cerrado", async () => {
  setupWalkIn();
  const tampered = await POST(
    req({
      kind: "walk_in_income",
      requestId: id,
      amount: 50,
      currency: "NIO",
      method: "efectivo_nio",
      account: "caja_fuerte_nio",
      concept: "Pase del día",
      fx: 36.7,
    }),
  );
  assert.equal(tampered.status, 422);
  assert.equal(calls.length, 1);

  setupWalkIn();
  const shortCash = await POST(
    req({
      kind: "walk_in_income",
      requestId: id,
      amount: 60,
      currency: "NIO",
      method: "efectivo_nio",
      account: "caja_fuerte_nio",
      concept: "Pase del día",
      cashReceived: 50,
      fx: 36.7,
    }),
  );
  assert.equal(shortCash.status, 422);
  assert.equal(calls.length, 0);

  setupWalkIn(walkInOptions, { data: null, error: { message: "CASH_SHIFT_REQUIRED", code: "P0001" } });
  const closed = await POST(
    req({
      kind: "walk_in_income",
      requestId: id,
      amount: 60,
      currency: "NIO",
      method: "efectivo_nio",
      account: "caja_fuerte_nio",
      concept: "Pase del día",
      fx: 36.7,
    }),
  );
  assert.equal(closed.status, 422);
  const body = await closed.json();
  assert.match(body.error, /iniciar tu turno de caja/i);
});

