#!/usr/bin/env node
/**
 * Prueba en PGlite de la migración `00124_piso_gimnasio_entrenadores.sql` (reglas A/A/A):
 *  1) Aplica sobre `00100` + `00123` y es 100 % idempotente.
 *  2) Mantiene `finance_writes_ready()` intacto.
 *  3) `trainer_floor_roster()` devuelve todos los socios ACTIVOS (piso + personalizados),
 *     excluye congelados/cancelados y NO incluye teléfono, correo, notas médicas ni precios.
 *  4) `gym_clients` sigue bloqueada por RLS para entrenadores (0 filas directas).
 *  5) En piso, cualquier entrenador con 2FA lee medidas/meta/rutina estándar/asistencia
 *     y registra NUEVAS medidas de cualquier socio activo (con `recorded_by = auth.uid()`),
 *     pero NO puede cambiar metas, rutina estándar ni rutina personalizada, ni medir congelados.
 *  6) Regla 3-A: otro entrenador (Pedro) lee la rutina `standard` de Ana, pero NO ve
 *     la rutina `personalized` que Juan le armó. Juan, Admin y Ana (`my_progress`) sí la ven.
 *  7) `trainer_floor_roster` y `trainer_floor_client` bloquean `cashier`, `member`, `anon`
 *     y entrenador sin 2FA (`aal1`).
 */
import assert from "node:assert/strict";
import { actors, createTestDb, sqlFile } from "./helpers/sql-test-db.mjs";

const ADMIN = "30000000-0000-4000-8000-000000000001";
const CASHIER = "30000000-0000-4000-8000-000000000002";
const JUAN = "30000000-0000-4000-8000-000000000003";
const PEDRO = "30000000-0000-4000-8000-000000000004";
const ANA_USER = "30000000-0000-4000-8000-000000000005";

const db = await createTestDb({
  extra: [
    "supabase/migrations/00100_entrenamiento_personal.sql",
    "supabase/migrations/00123_control_turnos_personalizados.sql",
    "supabase/migrations/00124_piso_gimnasio_entrenadores.sql",
  ],
});
// Idempotencia: aplicar 00124 por segunda vez.
await db.exec(sqlFile("supabase/migrations/00124_piso_gimnasio_entrenadores.sql"));

const { row, as, rpcAs } = actors(db);
const rowsAs = async (actor, aal, query, args = []) => (await as(actor, aal, query, args)).rows;

let checks = 0;
const ok = (name, cond) => {
  assert.ok(cond, name);
  checks += 1;
  console.log(`✅ ${name}`);
};

for (const [id, email, name, role] of [
  [ADMIN, "admin@test.local", "Carlos Admin", "admin"],
  [CASHIER, "caja@test.local", "Sofía Caja", "cashier"],
  [JUAN, "juan@test.local", "Juan Entrenador", "trainer"],
  [PEDRO, "pedro@test.local", "Pedro Entrenador", "trainer"],
  [ANA_USER, "ana@test.local", "Ana Socia", "member"],
]) {
  await db.query(`insert into auth.users(id, email) values($1, $2) on conflict do nothing`, [id, email]);
  await db.query(
    `insert into public.profiles(id, email, full_name, role)
     values($1, $2, $3, $4::public.user_role)
     on conflict (id) do update set full_name = excluded.full_name, role = excluded.role`,
    [id, email, name, role],
  );
}

const plan = await row(`select id, name_es from public.plans limit 1`);
const today = (await row(`select (now() at time zone 'America/Managua')::date::text as d`)).d;
const target = (await row(`select ((now() at time zone 'America/Managua')::date + 90)::text as d`)).d;

const ana = (
  await row(
    `update public.gym_clients
        set full_name = 'Ana Personalizada',
            phone = '+505 8888 0001',
            email = 'ana-priv@test.local',
            medical_notes = 'Secreto médico',
            height_cm = 165,
            plan_id = $1,
            status = 'active'
      where profile_id = $2
      returning id`,
    [plan?.id ?? null, ANA_USER],
  )
).id;

const luis = (
  await row(
    `insert into public.gym_clients(full_name, phone, email, medical_notes, height_cm, plan_id, status)
     values('Luis Piso', '+505 8888 0002', 'luis-priv@test.local', 'Asma leve', 176, $1, 'active')
     returning id`,
    [plan?.id ?? null],
  )
).id;

const congelado = (
  await row(
    `insert into public.gym_clients(full_name, status) values('Mario Congelado', 'frozen') returning id`,
  )
).id;

// Asignar a Ana como personalizada activa de Juan (Luis queda como socio general de piso).
await rpcAs(ADMIN, "aal2", "admin_assign_trainer_client", [JUAN, ana]);
await rpcAs(ADMIN, "aal2", "admin_set_personal_training", [JUAN, ana, true, true, true, true]);

// Rutinas para Ana (estándar + personalizada) y para Luis (estándar).
await rpcAs(ADMIN, "aal2", "set_client_routine", [
  ana,
  "Base Gym Ana",
  ["lunes"],
  JSON.stringify([{ ejercicio: "Sentadilla", series: 3, reps: "10" }]),
]);
await rpcAs(JUAN, "aal2", "set_client_personal_routine", [
  ana,
  "Plan Privado Juan",
  ["martes"],
  JSON.stringify([{ ejercicio: "Hip thrust", series: 4, reps: "8" }]),
]);
await rpcAs(ADMIN, "aal2", "set_client_routine", [
  luis,
  "Base Gym Luis",
  ["miercoles"],
  JSON.stringify([{ ejercicio: "Press banca", series: 3, reps: "10" }]),
]);
await db.query(
  `insert into public.client_visits(client_id, local_day, source) values($1, $2::date, 'manual')`,
  [luis, today],
);

// 1) Finanzas intactas.
ok("finance_writes_ready() sigue true", (await row("select public.finance_writes_ready() as ok")).ok === true);

// 2) trainer_floor_roster devuelve Ana y Luis, excluye congelado y sin PII ni precios.
const floor = await rowsAs(JUAN, "aal2", `select * from public.trainer_floor_roster()`);
const names = floor.map((r) => r.full_name);
ok("Juan ve a todos los socios activos (Ana y Luis) en piso", names.includes("Ana Personalizada") && names.includes("Luis Piso"));
ok("congelados quedan fuera de trainer_floor_roster", !names.includes("Mario Congelado"));
const sampleKeys = Object.keys(floor[0] ?? {});
ok(
  "trainer_floor_roster no expone phone, email, medical_notes ni precios",
  !sampleKeys.some((k) => /phone|email|medical|price|amount|debt|birth/i.test(k)),
);
const anaRow = floor.find((r) => r.client_id === ana);
const luisRow = floor.find((r) => r.client_id === luis);
ok(
  "marca is_my_personalized=true solo en Ana y visited_today=true en Luis",
  anaRow?.is_my_personalized === true && luisRow?.is_my_personalized === false && luisRow?.visited_today === true,
);

// 3) gym_clients sigue bloqueada para entrenadores (0 filas directas).
const directClients = await rowsAs(JUAN, "aal2", `select * from public.gym_clients`);
ok("Juan no puede leer gym_clients directo (0 filas)", directClients.length === 0);

// 4) Juan puede leer a Luis en piso y registrarle una NUEVA medición, pero NO editar meta/rutina.
const luisHeader = (await rowsAs(JUAN, "aal2", `select * from public.trainer_floor_client($1)`, [luis]))[0];
ok("trainer_floor_client entrega nombre y altura de Luis sin asignarlo", luisHeader?.full_name === "Luis Piso" && Number(luisHeader?.height_cm) === 176);

const luisRoutines = await rowsAs(JUAN, "aal2", `select name, routine_type from public.client_routines where client_id = $1`, [luis]);
ok("Juan lee la rutina estándar de Luis en piso", luisRoutines.length === 1 && luisRoutines[0].name === "Base Gym Luis");

const luisAtt = await rpcAs(JUAN, "aal2", "client_attendance", [luis]);
ok("Juan lee la asistencia de Luis en piso", luisAtt?.visits_30_days >= 1);

const measId = await rpcAs(JUAN, "aal2", "record_body_measurement", [
  luis,
  today,
  80.5,
  null,
  JSON.stringify({ cintura_cm: 84 }),
  "Control mensual de piso",
]);
const savedMeas = await row(`select recorded_by, weight_kg from public.body_measurements where id = $1`, [measId]);
ok("Juan registra nueva medición de Luis con recorded_by=Juan", savedMeas.recorded_by === JUAN && Number(savedMeas.weight_kg) === 80.5);

await assert.rejects(
  () => rpcAs(JUAN, "aal2", "set_client_goal", [luis, "ganancia", null, today, target, 85]),
  /AUTH/,
);
await assert.rejects(
  () => rpcAs(JUAN, "aal2", "set_client_personal_routine", [luis, "Intento", ["lunes"], JSON.stringify([{ ejercicio: "Remo", series: 3, reps: "10" }])]),
  /AUTH/,
);
await assert.rejects(
  () => rpcAs(JUAN, "aal2", "set_client_routine", [luis, "Intento", ["lunes"], JSON.stringify([{ ejercicio: "Remo", series: 3, reps: "10" }])]),
  /AUTH/,
);
ok("en piso Juan NO puede cambiar meta ni rutinas de Luis", true);

await assert.rejects(
  () => rpcAs(JUAN, "aal2", "record_body_measurement", [congelado, today, 75, null, "{}", null]),
  /AUTH/,
);
const frozenHeader = await rowsAs(JUAN, "aal2", `select * from public.trainer_floor_client($1)`, [congelado]);
ok("Juan no ve ni puede medir socios congelados", frozenHeader.length === 0);

// 5) Regla 3-A: Pedro (otro entrenador) NO ve la rutina personalizada de Ana.
const pedroAnaRoutines = await rowsAs(
  PEDRO,
  "aal2",
  `select name, routine_type from public.client_routines where client_id = $1 and status = 'activa'`,
  [ana],
);
ok(
  "Pedro ve solo la rutina estándar de Ana y NO la personalizada de Juan",
  pedroAnaRoutines.length === 1 && pedroAnaRoutines[0].routine_type === "standard" && pedroAnaRoutines[0].name === "Base Gym Ana",
);

const juanAnaRoutines = await rowsAs(
  JUAN,
  "aal2",
  `select name, routine_type from public.client_routines where client_id = $1 and status = 'activa' order by routine_type`,
  [ana],
);
ok(
  "Juan sí ve ambas rutinas de Ana (personalizada y estándar)",
  juanAnaRoutines.length === 2 && juanAnaRoutines.some((r) => r.routine_type === "personalized"),
);

const anaOwn = await rpcAs(ANA_USER, "aal1", "my_progress", []);
ok(
  "Ana sigue viendo su propia rutina personalizada y estándar vía my_progress",
  anaOwn?.routine?.name === "Base Gym Ana" && anaOwn?.personal_routine?.name === "Plan Privado Juan",
);

// 6) Pedro (en piso) también puede medir a Ana y leer su estándar sin ver la personalizada.
const pedroFloor = await rowsAs(PEDRO, "aal2", `select * from public.trainer_floor_roster()`);
const pedroAna = pedroFloor.find((r) => r.client_id === ana);
ok("para Pedro, Ana aparece en piso con is_my_personalized=false", pedroAna?.is_my_personalized === false);

// 7) Bloqueos de rol y 2FA.
await assert.rejects(() => rowsAs(JUAN, "aal1", `select * from public.trainer_floor_roster()`), /AUTH/);
await assert.rejects(() => rowsAs(CASHIER, "aal2", `select * from public.trainer_floor_roster()`), /AUTH/);
await assert.rejects(() => rowsAs(ANA_USER, "aal1", `select * from public.trainer_floor_roster()`), /AUTH/);
await assert.rejects(() => rowsAs(CASHIER, "aal2", `select * from public.trainer_floor_client($1)`, [luis]), /AUTH/);
await db.exec("reset role; delete from auth.current_user; set role anon");
await assert.rejects(() => db.query(`select * from public.trainer_floor_roster()`), /permission denied|42501/i);
await db.exec("reset role");
ok("RPCs de piso bloquean entrenador sin 2FA, caja, cliente y anon", true);

console.log(`\n${checks} comprobaciones PASS (00124 piso del gimnasio vs personalizados)`);
