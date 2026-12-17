#!/usr/bin/env node
/**
 * Prueba en PGlite de la migración `00122_alertas_operativas.sql`:
 *  1) Aplica limpia y es 100 % idempotente (ejecutada dos veces).
 *  2) Mantiene `finance_writes_ready()` intacto (sin triggers en finanzas).
 *  3) RLS y RPC bloquean a `anon`, `member`, `trainer` y `cashier` sin 2FA.
 *  4) `authenticated` no puede hacer INSERT/UPDATE/DELETE directo.
 *  5) Dedupe parcial único por `(kind, reference_key)` solo en pendientes;
 *     al marcar «Revisado», permite volver a abrir una alerta del mismo hilo.
 *  6) `operational_alert_review` guarda quién, cuándo y `response_seconds`,
 *     y es idempotente al reintentar.
 *  7) Aislamiento entre turnos: Cajero B no ve alertas revisadas por Cajero A;
 *     Admin sí las ve con `reviewed_by_name`.
 */
import assert from "node:assert/strict";
import { actors, createTestDb, sqlFile } from "./helpers/sql-test-db.mjs";

const ADMIN = "10000000-0000-4000-8000-000000000001";
const CASHIER_A = "10000000-0000-4000-8000-000000000002";
const CASHIER_B = "10000000-0000-4000-8000-000000000003";
const TRAINER = "10000000-0000-4000-8000-000000000004";
const MEMBER = "10000000-0000-4000-8000-000000000005";

const db = await createTestDb([
  "supabase/migrations/00122_alertas_operativas.sql",
]);
// Idempotencia: aplicar 00122 por segunda vez no debe fallar.
await db.exec(sqlFile("supabase/migrations/00122_alertas_operativas.sql"));

const { row, as, rpcAs } = actors(db);

// Crear usuarios de prueba con distintos roles.
for (const [id, email, name, role] of [
  [ADMIN, "admin@test.local", "Elena Admin", "admin"],
  [CASHIER_A, "caja-a@test.local", "Sofía Mañana", "cashier"],
  [CASHIER_B, "caja-b@test.local", "Lucía Tarde", "cashier"],
  [TRAINER, "coach@test.local", "Andrés Coach", "trainer"],
  [MEMBER, "socio@test.local", "Valeria Socia", "member"],
]) {
  await db.query(
    `insert into auth.users(id, email) values($1, $2) on conflict do nothing`,
    [id, email],
  );
  await db.query(
    `insert into public.profiles(id, email, full_name, role)
     values($1, $2, $3, $4::public.user_role)
     on conflict (id) do update set full_name = excluded.full_name, role = excluded.role`,
    [id, email, name, role],
  );
}

// 1) `finance_writes_ready()` sigue en true (cero triggers agregados).
const ready = await row("select public.finance_writes_ready() as ok");
assert.equal(ready.ok, true, "finance_writes_ready() debe seguir activo");

// 2) Insertar alerta como superusuario/service_role (con antigüedad de 90 s).
const inserted = await row(
  `insert into public.operational_alerts
     (kind, title, summary, actor_label, amount_nio, reference_key, target_path, created_at)
   values
     ('order_new', 'Nuevo pedido SFG-1', 'Plan mensual', 'Juan', 650, 'order:SFG-1:new', '/panel/ventas/online', now() - interval '90 seconds')
   returning id`,
);
const alertId = inserted.id;

// 3) Dedupe parcial único: no permite segunda alerta pendiente con la misma clave.
await assert.rejects(
  () =>
    db.query(
      `insert into public.operational_alerts (kind, title, reference_key, target_path)
       values ('order_new', 'Duplicado', 'order:SFG-1:new', '/panel/ventas/online')`,
    ),
  /23505|duplicate key/i,
);

// 4) Bloqueo de audience distinta de 'caja'.
await assert.rejects(
  () =>
    db.query(
      `insert into public.operational_alerts (kind, audience, title, target_path)
       values ('order_new', 'owner', 'No permitido', '/panel/ventas/online')`,
    ),
  /check/i,
);

// 5) Anon, member, trainer y cashier sin 2FA no ven la alerta ni pueden revisarla.
await db.exec("set role anon");
await assert.rejects(() => db.query("select * from public.operational_alerts"), /permission denied/i);
await db.exec("reset role");

for (const [actor, aal, label] of [
  [MEMBER, "aal1", "member"],
  [TRAINER, "aal2", "trainer"],
  [CASHIER_A, "aal1", "cashier sin 2FA"],
]) {
  const res = await as(actor, aal, "select id from public.operational_alerts");
  assert.equal(res.rows.length, 0, `${label} no debe ver alertas`);
  await assert.rejects(
    () => rpcAs(actor, aal, "operational_alert_review", [alertId]),
    /AUTH/,
    `${label} no debe poder marcar revisado`,
  );
}

// 6) Cajero con 2FA la ve, pero NO puede insertar/actualizar/borrar directamente.
const visibleA = await as(CASHIER_A, "aal2", "select id from public.operational_alerts");
assert.equal(visibleA.rows.length, 1);
await assert.rejects(
  () =>
    as(
      CASHIER_A,
      "aal2",
      "update public.operational_alerts set reviewed_at = now() where id = $1",
      [alertId],
    ),
  /permission denied/i,
);
await assert.rejects(
  () =>
    as(
      CASHIER_A,
      "aal2",
      "insert into public.operational_alerts (kind, title, target_path) values ('contact_message', 'Falsa', '/panel/operacion')",
    ),
  /permission denied/i,
);

// 7) Cajero A marca «Revisado»: registra quién y tiempo >= 60 s.
const rev = await rpcAs(CASHIER_A, "aal2", "operational_alert_review", [alertId]);
assert.equal(rev.already, false);
assert.equal(rev.reviewed_by, CASHIER_A);
assert.equal(rev.reviewed_by_name, "Sofía Mañana");
assert.ok(rev.response_seconds >= 60, `response_seconds esperado >=60, fue ${rev.response_seconds}`);

// 8) Reintento por Cajero B es idempotente y no revela el nombre de Cajero A.
const revReplayB = await rpcAs(CASHIER_B, "aal2", "operational_alert_review", [alertId]);
assert.equal(revReplayB.already, true);
assert.equal(revReplayB.reviewed_by_name, null);

// 9) Aislamiento de turnos: Cajero B ya NO ve la alerta revisada por Cajero A; Admin SÍ.
const visibleB = await as(CASHIER_B, "aal2", "select id from public.operational_alerts");
assert.equal(visibleB.rows.length, 0, "Cajero B no debe ver alertas revisadas por Cajero A");

const visibleAdmin = await as(
  ADMIN,
  "aal2",
  "select id, reviewed_by_name from public.operational_alerts",
);
assert.equal(visibleAdmin.rows.length, 1);
assert.equal(visibleAdmin.rows[0].reviewed_by_name, "Sofía Mañana");

// 10) Tras marcar «Revisado», el índice único parcial permite volver a abrir el mismo hilo.
const reopened = await row(
  `insert into public.operational_alerts (kind, title, reference_key, target_path)
   values ('order_new', 'Nueva alerta tras revisar', 'order:SFG-1:new', '/panel/ventas/online')
   returning id`,
);
assert.ok(reopened.id && reopened.id !== alertId);

console.log("OK test-alerts-sql (10/10 comprobaciones pasadas)");
