#!/usr/bin/env node
/**
 * Prueba en PGlite (base temporal en memoria) de `00125_entrenador_sin_mfa.sql` (opción 4-A):
 *  1) Aplica sobre `00100` + `00123` + `00124` y es idempotente.
 *  2) `is_trainer()` devuelve true para entrenador en `aal1` y `aal2`.
 *  3) `is_admin()`, `is_superadmin()`, `is_cashier()`, `is_staff()` y `crm_is_staff()`
 *     siguen exigiendo `aal2` (false en `aal1`).
 *  4) Un entrenador en `aal1` puede listar el piso, abrir cabecera y registrar medidas,
 *     pero sigue SIN acceso a `gym_clients`, `transactions`, `finance_read`,
 *     perfiles ajenos ni rutinas personalizadas de otro entrenador.
 *  5) `finance_writes_ready()` permanece en true.
 */
import assert from "node:assert/strict";
import { actors, createTestDb, sqlFile } from "./helpers/sql-test-db.mjs";

const ADMIN = "40000000-0000-4000-8000-000000000001";
const SUPER = "40000000-0000-4000-8000-000000000006";
const CASHIER = "40000000-0000-4000-8000-000000000002";
const TRAINER_1 = "40000000-0000-4000-8000-000000000003";
const TRAINER_2 = "40000000-0000-4000-8000-000000000004";
const MEMBER_1 = "40000000-0000-4000-8000-000000000005";

const db = await createTestDb({
  extra: [
    "supabase/migrations/00099_superadmin.sql",
    "supabase/migrations/00100_entrenamiento_personal.sql",
    "supabase/migrations/00123_control_turnos_personalizados.sql",
    "supabase/migrations/00124_piso_gimnasio_entrenadores.sql",
    "supabase/migrations/00125_entrenador_sin_mfa.sql",
  ],
});
// Idempotencia: aplicar 00125 por segunda vez no falla ni altera permisos.
await db.exec(sqlFile("supabase/migrations/00125_entrenador_sin_mfa.sql"));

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

await mkUser(ADMIN, "admin", "admin-test@example.invalid", "Admin Prueba");
await mkUser(SUPER, "superadmin", "super-test@example.invalid", "Super Prueba");
await mkUser(CASHIER, "cashier", "cashier-test@example.invalid", "Caja Prueba");
await mkUser(TRAINER_1, "trainer", "trainer1-test@example.invalid", "Entrenador Prueba 1");
await mkUser(TRAINER_2, "trainer", "trainer2-test@example.invalid", "Entrenador Prueba 2");
await mkUser(MEMBER_1, "member", "member1-test@example.invalid", "Socio Prueba 1");

const memberClient = (
  await row(
    `update public.gym_clients
        set full_name = 'Socio Prueba 1',
            phone = '+505 0000 0001',
            email = 'member1-test@example.invalid',
            medical_notes = 'Privado',
            status = 'active'
      where profile_id = $1
      returning id`,
    [MEMBER_1],
  )
).id;

const today = (await row(`select (now() at time zone 'America/Managua')::date::text as d`)).d;

const ready = await row(`select public.finance_writes_ready() as r`);
ok("finance_writes_ready() sigue true", ready.r === true || ready.r?.ready === true);

ok("entrenador aal1 es entrenador", (await fn(TRAINER_1, "aal1", "is_trainer")) === true);
ok("entrenador aal2 es entrenador", (await fn(TRAINER_1, "aal2", "is_trainer")) === true);
ok("admin, caja y socio no son entrenador", !(await fn(ADMIN, "aal2", "is_trainer")) && !(await fn(CASHIER, "aal2", "is_trainer")) && !(await fn(MEMBER_1, "aal1", "is_trainer")));

ok("admin aal1 sigue bloqueado (requiere 2FA)", (await fn(ADMIN, "aal1", "is_admin")) === false);
ok("admin aal2 sigue autorizado", (await fn(ADMIN, "aal2", "is_admin")) === true);
ok("superadmin aal1 sigue bloqueado y aal2 autorizado", (await fn(SUPER, "aal1", "is_superadmin")) === false && (await fn(SUPER, "aal2", "is_superadmin")) === true);
ok("caja aal1 sigue bloqueado (requiere 2FA)", (await fn(CASHIER, "aal1", "is_cashier")) === false && (await fn(CASHIER, "aal1", "crm_is_staff")) === false && (await fn(CASHIER, "aal1", "is_staff")) === false);
ok("caja aal2 sigue autorizado", (await fn(CASHIER, "aal2", "is_cashier")) === true && (await fn(CASHIER, "aal2", "crm_is_staff")) === true && (await fn(CASHIER, "aal2", "is_staff")) === true);
ok("entrenador aal1 NO es crm_is_staff ni is_staff ni is_cashier ni is_admin", !(await fn(TRAINER_1, "aal1", "crm_is_staff")) && !(await fn(TRAINER_1, "aal1", "is_staff")) && !(await fn(TRAINER_1, "aal1", "is_cashier")) && !(await fn(TRAINER_1, "aal1", "is_admin")));

const roster = await rowsAs(TRAINER_1, "aal1", `select * from public.trainer_floor_roster()`);
ok("entrenador aal1 ve el piso del gimnasio", roster.some((r) => r.client_id === memberClient));

const header = await rowsAs(TRAINER_1, "aal1", `select * from public.trainer_floor_client($1)`, [memberClient]);
ok("entrenador aal1 consulta cabecera de piso sin PII", header.length === 1 && !("phone" in header[0]) && !("email" in header[0]));

const measId = await rpcAs(TRAINER_1, "aal1", "record_body_measurement", [memberClient, today, 70, 170, "{}", null]);
ok("entrenador aal1 registra medición en piso", typeof measId === "string" && measId.length > 0);

ok("entrenador aal1 NO lee gym_clients directo (0 filas)", (await rowsAs(TRAINER_1, "aal1", `select id from public.gym_clients`)).length === 0);
ok("entrenador aal1 NO lee transacciones (0 filas)", (await rowsAs(TRAINER_1, "aal1", `select id from public.transactions`)).length === 0);
ok("entrenador aal1 NO lee perfiles ajenos (0 filas)", (await rowsAs(TRAINER_1, "aal1", `select id from public.profiles where id <> $1`, [TRAINER_1])).length === 0);
await assert.rejects(() => rowsAs(TRAINER_1, "aal1", `select public.finance_read('summary', 5)`), /AUTH|permission denied/i);
ok("entrenador aal1 NO llama finance_read", true);

await db.exec("reset role; delete from auth.current_user; set role anon");
await assert.rejects(() => db.query(`select public.is_trainer()`), /permission denied|42501/i);
await db.exec("reset role");
ok("anon no puede ejecutar is_trainer()", true);

// Entrenador 2 en aal1 tampoco lee rutina personalizada de Entrenador 1.
await rpcAs(ADMIN, "aal2", "admin_assign_trainer_client", [TRAINER_1, memberClient]);
await rpcAs(ADMIN, "aal2", "admin_set_personal_training", [TRAINER_1, memberClient, true, true, true, true]);
await rpcAs(TRAINER_1, "aal1", "set_client_personal_routine", [
  memberClient,
  "Rutina Privada Prueba",
  ["martes"],
  JSON.stringify([{ ejercicio: "Sentadilla", series: 3, reps: "10" }]),
]);
const t2Routines = await rowsAs(TRAINER_2, "aal1", `select name from public.client_routines where client_id = $1 and routine_type = 'personalized'`, [memberClient]);
ok("entrenador 1 aal1 guarda su rutina personalizada y entrenador 2 aal1 no la ve", t2Routines.length === 0);

console.log(`\n${checks} comprobaciones PASS (00125 entrenador sin MFA)`);
