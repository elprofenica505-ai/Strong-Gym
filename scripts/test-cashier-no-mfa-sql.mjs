#!/usr/bin/env node
/**
 * Prueba en PGlite (base temporal en memoria) de `00126_caja_sin_mfa.sql`:
 *  1) Aplica sobre `00099` + `00125` y es idempotente.
 *  2) `is_cashier()`, `is_staff()` y `crm_is_staff()` devuelven true para `cashier`
 *     tanto en `aal1` como en `aal2`.
 *  3) `cashier_daily_close_enabled()` devuelve true para `cashier` en `aal1` solo
 *     cuando el interruptor `cashier_can_view_daily_close` está encendido.
 *  4) `is_admin()`, `is_superadmin()`, `is_staff()` y `crm_is_staff()` siguen
 *     exigiendo `aal2` para `admin` y `superadmin` (false en `aal1`).
 *  5) `trainer`, `member` y `anon` siguen bloqueados de funciones de caja/personal/admin.
 *  6) `cashier` en `aal1` puede consultar `cashier_permissions()` y `crm_options()`,
 *     pero sigue SIN acceso a operaciones exclusivas de admin (`admin_set_role`,
 *     editar `staff_permissions`, `is_admin()`).
 *  7) `finance_writes_ready()` permanece en true.
 */
import assert from "node:assert/strict";
import { actors, createTestDb, sqlFile } from "./helpers/sql-test-db.mjs";

const ADMIN = "50000000-0000-4000-8000-000000000001";
const SUPER = "50000000-0000-4000-8000-000000000002";
const CASHIER = "50000000-0000-4000-8000-000000000003";
const TRAINER = "50000000-0000-4000-8000-000000000004";
const MEMBER = "50000000-0000-4000-8000-000000000005";

const db = await createTestDb({
  extra: [
    "supabase/migrations/00099_superadmin.sql",
    "supabase/migrations/00125_entrenador_sin_mfa.sql",
    "supabase/migrations/00126_caja_sin_mfa.sql",
  ],
});
// Idempotencia: aplicar 00126 por segunda vez no falla ni altera permisos.
await db.exec(sqlFile("supabase/migrations/00126_caja_sin_mfa.sql"));

const { as, rpcAs } = actors(db);
const rowsAs = async (actor, aal, q, args = []) => (await as(actor, aal, q, args)).rows;
const row = async (q, args = []) => (await db.query(q, args)).rows[0];
const fn = async (actor, aal, name) => (await rowsAs(actor, aal, `select public.${name}() as v`))[0].v;

let checks = 0;
const ok = (label, cond) => {
  assert.ok(cond, `FAIL: ${label}`);
  checks++;
  console.log(`✅ ${label}`);
};

const mkUser = async (id, role, email, name) => {
  await db.query(
    `insert into auth.users(id, email, raw_user_meta_data) values($1, $2, $3::jsonb)`,
    [id, email, JSON.stringify({ full_name: name })],
  );
  await db.query(`update public.profiles set role = $2, full_name = $3 where id = $1`, [id, role, name]);
};

await mkUser(ADMIN, "admin", "admin-c126@example.invalid", "Admin Prueba");
await mkUser(SUPER, "superadmin", "super-c126@example.invalid", "Super Prueba");
await mkUser(CASHIER, "cashier", "cashier-c126@example.invalid", "Caja Prueba");
await mkUser(TRAINER, "trainer", "trainer-c126@example.invalid", "Entrenador Prueba");
await mkUser(MEMBER, "member", "member-c126@example.invalid", "Socio Prueba");

const ready = await row(`select public.finance_writes_ready() as r`);
ok("finance_writes_ready() sigue true", ready.r === true || ready.r?.ready === true);

ok(
  "caja aal1 pasa is_cashier, is_staff y crm_is_staff",
  (await fn(CASHIER, "aal1", "is_cashier")) === true &&
    (await fn(CASHIER, "aal1", "is_staff")) === true &&
    (await fn(CASHIER, "aal1", "crm_is_staff")) === true,
);
ok(
  "caja aal2 sigue pasando is_cashier, is_staff y crm_is_staff",
  (await fn(CASHIER, "aal2", "is_cashier")) === true &&
    (await fn(CASHIER, "aal2", "is_staff")) === true &&
    (await fn(CASHIER, "aal2", "crm_is_staff")) === true,
);

ok(
  "caja aal1 NO es admin ni superadmin ni entrenador",
  !(await fn(CASHIER, "aal1", "is_admin")) &&
    !(await fn(CASHIER, "aal1", "is_superadmin")) &&
    !(await fn(CASHIER, "aal1", "is_trainer")),
);

ok(
  "admin aal1 sigue bloqueado en is_admin, is_staff y crm_is_staff",
  !(await fn(ADMIN, "aal1", "is_admin")) &&
    !(await fn(ADMIN, "aal1", "is_staff")) &&
    !(await fn(ADMIN, "aal1", "crm_is_staff")),
);
ok(
  "admin aal2 sigue autorizado en is_admin, is_staff y crm_is_staff",
  (await fn(ADMIN, "aal2", "is_admin")) === true &&
    (await fn(ADMIN, "aal2", "is_staff")) === true &&
    (await fn(ADMIN, "aal2", "crm_is_staff")) === true,
);
ok(
  "superadmin aal1 sigue bloqueado y aal2 autorizado",
  !(await fn(SUPER, "aal1", "is_superadmin")) &&
    !(await fn(SUPER, "aal1", "is_admin")) &&
    !(await fn(SUPER, "aal1", "is_staff")) &&
    !(await fn(SUPER, "aal1", "crm_is_staff")) &&
    (await fn(SUPER, "aal2", "is_superadmin")) === true &&
    (await fn(SUPER, "aal2", "is_staff")) === true &&
    (await fn(SUPER, "aal2", "crm_is_staff")) === true,
);
ok(
  "entrenador y socio NO pasan is_cashier, is_staff ni crm_is_staff",
  !(await fn(TRAINER, "aal1", "is_cashier")) &&
    !(await fn(TRAINER, "aal1", "is_staff")) &&
    !(await fn(TRAINER, "aal1", "crm_is_staff")) &&
    !(await fn(MEMBER, "aal1", "is_cashier")) &&
    !(await fn(MEMBER, "aal1", "is_staff")) &&
    !(await fn(MEMBER, "aal1", "crm_is_staff")),
);

// Interruptor cashier_can_view_daily_close respetado en aal1.
await db.query(`update public.staff_permissions set enabled = false where key = 'cashier_can_view_daily_close'`);
ok("cashier_daily_close_enabled false cuando interruptor apagado", (await fn(CASHIER, "aal1", "cashier_daily_close_enabled")) === false);
await db.query(`update public.staff_permissions set enabled = true where key = 'cashier_can_view_daily_close'`);
ok("cashier_daily_close_enabled true en aal1 cuando interruptor encendido", (await fn(CASHIER, "aal1", "cashier_daily_close_enabled")) === true);
ok("cashier_daily_close_enabled false para admin y socio", !(await fn(ADMIN, "aal2", "cashier_daily_close_enabled")) && !(await fn(MEMBER, "aal1", "cashier_daily_close_enabled")));

// Operaciones reales de caja en aal1.
const perms = await rpcAs(CASHIER, "aal1", "cashier_permissions", []);
ok("caja aal1 lee cashier_permissions()", perms !== null && typeof perms === "object");

const opts = await rpcAs(CASHIER, "aal1", "crm_options", []);
ok("caja aal1 lee crm_options()", opts !== null && typeof opts === "object");

const fin = await rpcAs(CASHIER, "aal1", "finance_read", ["summary", 5]);
ok("caja aal1 lee finance_read('summary', 5)", fin !== null && typeof fin === "object");

// Operaciones exclusivas de admin siguen bloqueadas para caja en aal1.
await assert.rejects(() => rpcAs(CASHIER, "aal1", "admin_set_role", [MEMBER, "trainer"]), /AUTH/i);
ok("caja aal1 NO puede cambiar roles (admin_set_role)", true);

const updatedPerms = await rowsAs(CASHIER, "aal1", `update public.staff_permissions set enabled = false where key = 'cashier_can_view_daily_close' returning key`);
ok("caja aal1 NO puede modificar staff_permissions", updatedPerms.length === 0);

// anon no puede ejecutar ninguna de las 4 funciones.
await db.exec("reset role; delete from auth.current_user; set role anon");
for (const name of ["is_cashier", "cashier_daily_close_enabled", "is_staff", "crm_is_staff"]) {
  await assert.rejects(() => db.query(`select public.${name}()`), /permission denied|42501/i);
}
await db.exec("reset role");
ok("anon no puede ejecutar is_cashier, cashier_daily_close_enabled, is_staff ni crm_is_staff", true);

console.log(`\n${checks} comprobaciones PASS (00126 caja sin MFA)`);
