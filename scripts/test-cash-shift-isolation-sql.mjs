#!/usr/bin/env node
/**
 * Pruebas en PostgreSQL real (PGlite) de la migración 00121:
 *  - `finance_writes_ready()` permanece `true` (cero triggers nuevos).
 *  - Cajera sin turno abierto no puede cobrar (`CASH_SHIFT_REQUIRED`).
 *  - Cajera con turno abierto de otra persona no puede cobrar (`CASH_SHIFT_OTHER_USER`)
 *    ni ver montos de la otra cajera (`finance_cash_state`, `finance_read`,
 *    `finance_movements_page`, `finance_receipt` ni SELECT directo con RLS).
 *  - Al abrir su propio turno, ve SOLO los movimientos de ese turno.
 *  - Al cerrar el turno matutino y abrir el vespertino, el vespertino arranca en C$0
 *    sin mezclar cobros ni historial de la mañana.
 *  - Admin sigue pudiendo cobrar sin turno y viendo el panorama completo.
 *  - Re-aplicar 00121 es idempotente.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { actors, createTestDb } from "./helpers/sql-test-db.mjs";

const extra = [
  "supabase/migrations/00080_anulacion_controlada.sql",
  "supabase/migrations/00081_efectivo_y_vuelto.sql",
  "supabase/migrations/00082_anulacion_devuelve_stock.sql",
  "supabase/migrations/00083_permiso_de_caja_ejecutable.sql",
  "supabase/migrations/00084_movimientos_paginados.sql",
  "supabase/migrations/00087_cierre_y_arqueo_de_caja.sql",
  "supabase/migrations/00088_anular_caja_cerrada.sql",
  "supabase/migrations/00095_cuentas_catalogos.sql",
  "supabase/migrations/00096_transferencias_y_arqueo.sql",
  "supabase/migrations/00099_superadmin.sql",
  "supabase/migrations/00106_caja_aprobacion_y_cuentas_principales.sql",
  "supabase/migrations/00115_seguridad_y_tablas_base.sql",
  "supabase/migrations/00116_caja_nio_y_visibilidad_inactivos.sql",
  "supabase/migrations/00117_rls_restrictivo_cuentas_y_ocupacion.sql",
  "supabase/migrations/00121_turno_obligatorio_y_aislamiento.sql",
];

const db = await createTestDb({ extra });
const { as, rpcAs } = actors(db);

async function makeUser(email, role, fullName) {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [email, JSON.stringify({ full_name: fullName })]
  );
  const id = rows[0].id;
  await db.query(
    `insert into public.profiles (id, email, full_name, role) values ($1, $2, $3, $4::public.user_role)
     on conflict (id) do update set email = excluded.email, full_name = excluded.full_name, role = excluded.role`,
    [id, email, fullName, role]
  );
  return id;
}

const asUser = (actor, query, args = []) => as(actor, "aal2", query, args);
const rpc = async (actor, name, args = []) => rpcAs(actor, "aal2", name, args);
async function mustFail(promise) {
  try {
    await promise;
  } catch (err) {
    return String(err?.message ?? err);
  }
  throw new Error("Se esperaba que fallara pero tuvo éxito");
}

const sql00121 = readFileSync(
  new URL("../supabase/migrations/00121_turno_obligatorio_y_aislamiento.sql", import.meta.url),
  "utf8"
);

// Cuenta y método de pago de prueba.
await db.exec(`
  insert into public.bank_accounts (id, name, account_type, currency, balance, is_active)
  values ('caja_fuerte_nio', 'Caja fuerte NIO', 'caja_fuerte', 'NIO', 0, true)
  on conflict (id) do update set is_active = true, account_type = 'caja_fuerte', currency = 'NIO';
  insert into public.payment_methods (id, name, currency, is_active)
  values ('efectivo_nio', 'Efectivo C$', 'NIO', true)
  on conflict (id) do update set is_active = true;
`);
const methodId = "efectivo_nio";

const admin = await makeUser("admin@test.local", "admin", "Admin Prueba");
const morning = await makeUser("manana@test.local", "cashier", "Cajera Mañana");
const afternoon = await makeUser("tarde@test.local", "cashier", "Cajera Tarde");

const { rows: clientRows } = await db.query(
  `insert into public.gym_clients (full_name, phone) values ('Cliente Prueba', '88881111') returning id`
);
const clientId = clientRows[0].id;

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`✅ ${name}`);
}

const recordSale = (actor, amount, concept, reqId = randomUUID()) =>
  rpc(actor, "finance_record_movement", [
    reqId,
    "service_income",
    clientId,
    amount,
    "NIO",
    methodId,
    "caja_fuerte_nio",
    concept,
    36.6243,
    null,
    null,
  ]);

await check("finance_writes_ready() sigue en true (sin triggers en transactions)", async () => {
  const { rows } = await db.query("select public.finance_writes_ready() as v");
  assert.equal(rows[0].v, true);
});

await check("cajera sin turno abierto no puede cobrar (CASH_SHIFT_REQUIRED)", async () => {
  const err = await mustFail(recordSale(morning, 60, "Pase sin turno"));
  assert.match(err, /CASH_SHIFT_REQUIRED/);
});

let adminTxId;
await check("admin puede cobrar sin turno y deja cash_session_id en null", async () => {
  adminTxId = await recordSale(admin, 500, "Cobro directo admin");
  assert.ok(adminTxId);
  const { rows } = await db.query("select cash_session_id from public.transactions where id = $1", [adminTxId]);
  assert.equal(rows[0].cash_session_id, null);
});

await check("cajera sin turno ve 0 cobros, 0 movimientos y 0 filas por RLS directo", async () => {
  const summary = await rpc(morning, "finance_read", ["summary", 30]);
  assert.equal(Number(summary.data.incomeToday), 0);
  assert.equal(Number(summary.data.txToday), 0);
  const tx = await rpc(morning, "finance_read", ["transactions", 30]);
  assert.deepEqual(tx.data, []);
  const page = await rpc(morning, "finance_movements_page");
  assert.equal(page.total, 0);
  const direct = await asUser(morning, "select count(*)::int as c from public.transactions");
  assert.equal(direct.rows[0].c, 0);
});

let shiftMorning;
await check("cajera matutina abre turno con C$1,000 de fondo inicial", async () => {
  shiftMorning = await rpc(morning, "finance_cash_open", [randomUUID(), 1000, 0, "Turno mañana"]);
  assert.ok(shiftMorning.id);
  assert.equal(shiftMorning.open, true);
});

let morningTxId;
const morningReqId = randomUUID();
await check("cajera matutina cobra C$60 y queda estampado con su cash_session_id", async () => {
  morningTxId = await recordSale(morning, 60, "Pase del día mañana", morningReqId);
  const { rows } = await db.query("select cash_session_id from public.transactions where id = $1", [morningTxId]);
  assert.equal(rows[0].cash_session_id, shiftMorning.id);
});

await check("cajera matutina ve solo su cobro (C$60), nunca el del admin (C$500), y movements restaurados", async () => {
  const summary = await rpc(morning, "finance_read", ["summary", 30]);
  assert.equal(Number(summary.data.incomeToday), 60);
  assert.equal(Number(summary.data.txToday), 1);
  assert.equal(summary.data.openRegister.openedById, morning);
  const state = await rpc(morning, "finance_cash_state");
  assert.equal(Number(state.open.movements.incomeNio), 60);
  assert.equal(Number(state.open.expectedNio), 1060);
  const page = await rpc(morning, "finance_movements_page");
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].id, morningTxId);
  const direct = await asUser(morning, "select id from public.transactions");
  assert.deepEqual(direct.rows.map((r) => r.id), [morningTxId]);
});

await check("cajera vespertina bloqueada mientras matutina sigue abierta (CASH_SHIFT_OTHER_USER)", async () => {
  const err = await mustFail(recordSale(afternoon, 80, "Pase interrumpido"));
  assert.match(err, /CASH_SHIFT_OTHER_USER/);
});

await check("cajera vespertina ve quién abrió el turno pero C$0 en todos los montos y cero filas", async () => {
  const state = await rpc(afternoon, "finance_cash_state");
  assert.equal(state.open.openedByName, "Cajera Mañana");
  assert.equal(Number(state.open.openingNio), 0);
  assert.equal(Number(state.open.expectedNio), 0);
  assert.equal(Number(state.open.movements.incomeNio), 0);
  assert.deepEqual(state.history, []);

  const summary = await rpc(afternoon, "finance_read", ["summary", 30]);
  assert.equal(Number(summary.data.incomeToday), 0);
  assert.equal(Number(summary.data.openRegister.openingAmount), 0);
  assert.equal(summary.data.openRegister.openedByName, "Cajera Mañana");

  const receiptErr = await mustFail(rpc(afternoon, "finance_receipt", [morningTxId]));
  assert.match(receiptErr, /AUTH/);

  const direct = await asUser(afternoon, "select count(*)::int as c from public.transactions");
  assert.equal(direct.rows[0].c, 0);
});

await check("matutina cierra turno y reintento idempotente de su cobro anterior sigue respondiendo", async () => {
  const closed = await rpc(morning, "finance_cash_close", [randomUUID(), shiftMorning.id, 1060, 0, "Todo cuadrado"]);
  assert.equal(closed.open, false);
  assert.equal(Number(closed.countedNio), 1060);
  assert.equal(Number(closed.expectedNio), 1060);

  const replay = await recordSale(morning, 60, "Pase del día mañana", morningReqId);
  assert.equal(replay, morningTxId);

  const afterCloseErr = await mustFail(recordSale(morning, 60, "Cobro después de cerrar"));
  assert.match(afterCloseErr, /CASH_SHIFT_REQUIRED/);
});

await check("vespertina abre su turno, cobra C$250 y no ve ni el cobro ni el historial de la mañana", async () => {
  const shiftAfternoon = await rpc(afternoon, "finance_cash_open", [randomUUID(), 500, 0, "Turno tarde"]);
  const afternoonTxId = await recordSale(afternoon, 250, "Mensualidad tarde");

  const summary = await rpc(afternoon, "finance_read", ["summary", 30]);
  assert.equal(Number(summary.data.incomeToday), 250);
  assert.equal(Number(summary.data.txToday), 1);

  const page = await rpc(afternoon, "finance_movements_page");
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].id, afternoonTxId);
  assert.notEqual(page.rows[0].id, morningTxId);

  const state = await rpc(afternoon, "finance_cash_state");
  assert.equal(state.open.id, shiftAfternoon.id);
  assert.equal(state.history.length, 0);

  const voidPlan = await rpc(afternoon, "finance_void_plan", [morningTxId]);
  assert.equal(voidPlan.allowed, false);
});

await check("admin ve los 3 movimientos y el historial completo de ambas cajeras", async () => {
  const page = await rpc(admin, "finance_movements_page");
  assert.equal(page.total, 3);
  const state = await rpc(admin, "finance_cash_state");
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].openedByName, "Cajera Mañana");
  assert.equal(state.open.openedByName, "Cajera Tarde");
});

await check("re-aplicar 00121 es idempotente y finance_writes_ready() sigue en true", async () => {
  await db.exec(sql00121);
  const { rows } = await db.query("select public.finance_writes_ready() as v");
  assert.equal(rows[0].v, true);
});

await db.close();
console.log(`\n🎉 ${passed}/${passed} pruebas de turno obligatorio y aislamiento pasaron.`);
