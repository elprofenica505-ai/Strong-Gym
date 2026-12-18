#!/usr/bin/env node
/**
 * Prueba en PGlite de la migración `00123_control_turnos_personalizados.sql`:
 *  1) Aplica sobre `00100_entrenamiento_personal.sql` y es 100 % idempotente.
 *  2) Mantiene `finance_writes_ready()` intacto (sin triggers en finanzas).
 *  3) Crea la fila inicial `06:00–13:00`, `13:00–21:00`, `apply_saturdays = false`.
 *  4) RLS bloquea lectura y escritura directa para `anon`, `member`, `cashier` (incluso aal2),
 *     `trainer` (incluso aal2) y `admin` sin aal2.
 *  5) Admin con aal2 actualiza horarios, rechaza horarios traslapados/invertidos,
 *     agrega (con upsert) y quita excepciones.
 *  6) Índice único parcial impide duplicar evento `check_in` en el mismo día, pero
 *     permite múltiples eventos `edit_*` en el mismo día.
 *  7) `personal_training_shift_notice` devuelve contexto al entrenador asignado
 *     sin exponer conteos ni eventos, devuelve null si no es su socio personalizado
 *     y bloquea a entrenadores sin acceso aprobado y a `member`.
 */
import assert from "node:assert/strict";
import { actors, createTestDb, sqlFile } from "./helpers/sql-test-db.mjs";

const ADMIN = "20000000-0000-4000-8000-000000000001";
const CASHIER = "20000000-0000-4000-8000-000000000002";
const JUAN = "20000000-0000-4000-8000-000000000003";
const OTHER_TRAINER = "20000000-0000-4000-8000-000000000004";
const MEMBER = "20000000-0000-4000-8000-000000000005";

const db = await createTestDb({
  extra: [
    "supabase/migrations/00100_entrenamiento_personal.sql",
    "supabase/migrations/00123_control_turnos_personalizados.sql",
  ],
});
// Idempotencia: segunda ejecución limpia.
await db.exec(sqlFile("supabase/migrations/00123_control_turnos_personalizados.sql"));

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
  [OTHER_TRAINER, "pedro@test.local", "Pedro Entrenador", "trainer"],
  [MEMBER, "ana-u@test.local", "Ana Socia", "member"],
]) {
  await db.query(`insert into auth.users(id, email) values($1, $2) on conflict do nothing`, [id, email]);
  await db.query(
    `insert into public.profiles(id, email, full_name, role)
     values($1, $2, $3, $4::public.user_role)
     on conflict (id) do update set full_name = excluded.full_name, role = excluded.role`,
    [id, email, name, role],
  );
}

const ana = (
  await row(
    `insert into public.gym_clients(full_name, status) values('Ana Personalizada', 'active') returning id`,
  )
).id;

// 1) Finanzas intactas.
ok("finance_writes_ready() sigue true", (await row("select public.finance_writes_ready() as ok")).ok === true);

// 2) Defaults iniciales.
const def = await row(`
  select to_char(morning_start, 'HH24:MI') as ms,
         to_char(morning_end, 'HH24:MI') as me,
         to_char(evening_start, 'HH24:MI') as es,
         to_char(evening_end, 'HH24:MI') as ee,
         apply_saturdays
    from public.trainer_shift_settings where id = 1
`);
ok(
  "fila por defecto es 06:00–13:00, 13:00–21:00, solo lunes a viernes",
  def.ms === "06:00" && def.me === "13:00" && def.es === "13:00" && def.ee === "21:00" && def.apply_saturdays === false,
);

// Configurar acceso de Juan → Ana y turno vespertino.
await rpcAs(ADMIN, "aal2", "admin_assign_trainer_client", [JUAN, ana]);
await rpcAs(ADMIN, "aal2", "admin_set_trainer_shift", [JUAN, "evening"]);
await rpcAs(ADMIN, "aal2", "admin_set_personal_training", [JUAN, ana, true, true, true, true]);
await rpcAs(ADMIN, "aal2", "admin_add_trainer_shift_exception", [JUAN, "2026-12-24", "Feriado"]);

// Insertar evento check_in como service_role/owner.
await db.query(
  `insert into public.personal_training_overlap_events
     (event_kind, trainer_id, client_id, local_day, local_time, trainer_shift, detected_shift, detail)
   values ('check_in', $1, $2, '2026-12-17', '16:02', 'evening', 'evening', 'Entrada general')`,
  [JUAN, ana],
);

// 3) Dedupe parcial check_in vs múltiples edit_*.
await assert.rejects(
  () =>
    db.query(
      `insert into public.personal_training_overlap_events
         (event_kind, trainer_id, client_id, local_day, local_time, trainer_shift, detected_shift)
       values ('check_in', $1, $2, '2026-12-17', '16:15', 'evening', 'evening')`,
      [JUAN, ana],
    ),
  /23505|unique/i,
);
ok("no permite duplicar evento check_in en el mismo día", true);

await db.query(
  `insert into public.personal_training_overlap_events
     (event_kind, trainer_id, client_id, local_day, local_time, trainer_shift, detected_shift)
   values
     ('edit_routine', $1, $2, '2026-12-17', '16:20', 'evening', 'evening'),
     ('edit_goal', $1, $2, '2026-12-17', '16:25', 'evening', 'evening')`,
  [JUAN, ana],
);
ok("permite registrar varias ediciones en el mismo día", true);

// 4) RLS: Caja, entrenador, miembro, admin sin 2FA y anon no ven ninguna de las 3 tablas.
for (const [label, userId, aal] of [
  ["cashier aal2", CASHIER, "aal2"],
  ["trainer aal2", JUAN, "aal2"],
  ["member aal1", MEMBER, "aal1"],
  ["admin sin 2FA", ADMIN, "aal1"],
]) {
  for (const tbl of [
    "trainer_shift_settings",
    "trainer_shift_exceptions",
    "personal_training_overlap_events",
  ]) {
    const res = await rowsAs(userId, aal, `select count(*)::int as n from public.${tbl}`);
    assert.equal(res[0].n, 0, `${label} no debe leer filas de ${tbl}`);
  }
}
await db.exec("reset role; delete from auth.current_user; set role anon");
for (const tbl of [
  "trainer_shift_settings",
  "trainer_shift_exceptions",
  "personal_training_overlap_events",
]) {
  await assert.rejects(() => db.query(`select * from public.${tbl}`), /permission denied|42501/i);
}
await db.exec("reset role");
ok("Caja, entrenador, cliente, admin sin 2FA y anon bloqueados en las 3 tablas", true);

// 5) Admin sin 2FA / Caja / Entrenador no pueden llamar RPCs admin.
await assert.rejects(
  () => rpcAs(CASHIER, "aal2", "admin_set_trainer_shift_settings", ["07:00", "12:00", "13:00", "20:00", false]),
  /AUTH/,
);
await assert.rejects(
  () => rpcAs(JUAN, "aal2", "admin_add_trainer_shift_exception", [JUAN, "2026-12-25", "auto"]),
  /AUTH/,
);
await assert.rejects(
  () => rpcAs(ADMIN, "aal1", "admin_set_trainer_shift_settings", ["07:00", "12:00", "13:00", "20:00", false]),
  /AUTH/,
);
ok("RPCs admin bloquean caja, entrenador y admin sin 2FA", true);

// 6) Escritura directa bloqueada incluso para admin aal2 (solo vía RPC).
await assert.rejects(
  () => as(ADMIN, "aal2", "update public.trainer_shift_settings set apply_saturdays = true where id = 1"),
  /permission denied|42501/i,
);
await assert.rejects(
  () => as(ADMIN, "aal2", "delete from public.personal_training_overlap_events"),
  /permission denied|42501/i,
);
ok("authenticated no puede escribir ni borrar directamente en las tablas", true);

// 7) Admin aal2 actualiza horarios y se rechazan horarios traslapados/invertidos.
await assert.rejects(
  () => rpcAs(ADMIN, "aal2", "admin_set_trainer_shift_settings", ["06:00", "14:00", "13:00", "21:00", false]),
  /INVALID_HOURS/,
);
await assert.rejects(
  () => rpcAs(ADMIN, "aal2", "admin_set_trainer_shift_settings", ["12:00", "06:00", "13:00", "21:00", false]),
  /INVALID_HOURS/,
);
await rpcAs(ADMIN, "aal2", "admin_set_trainer_shift_settings", ["06:00", "12:00", "14:00", "21:00", true]);
const updated = (
  await rowsAs(
    ADMIN,
    "aal2",
    `select to_char(morning_end,'HH24:MI') as me, to_char(evening_start,'HH24:MI') as es, apply_saturdays from public.trainer_shift_settings where id=1`,
  )
)[0];
ok(
  "admin aal2 actualiza horarios con pausa de mediodía y sábados",
  updated.me === "12:00" && updated.es === "14:00" && updated.apply_saturdays === true,
);

// 8) Upsert y eliminación de excepción.
const excId = await rpcAs(ADMIN, "aal2", "admin_add_trainer_shift_exception", [
  JUAN,
  "2026-12-24",
  "Cambio de turno",
]);
const excRow = (
  await rowsAs(ADMIN, "aal2", "select reason from public.trainer_shift_exceptions where id = $1", [excId])
)[0];
ok("excepción del mismo día hace upsert del motivo", excRow.reason === "Cambio de turno");
await rpcAs(ADMIN, "aal2", "admin_remove_trainer_shift_exception", [excId]);
const excLeft = (
  await rowsAs(ADMIN, "aal2", "select count(*)::int as n from public.trainer_shift_exceptions where id = $1", [excId])
)[0].n;
ok("admin aal2 elimina excepción correctamente", excLeft === 0);

// 9) personal_training_shift_notice para Juan, otro entrenador y miembro.
const notice = await rpcAs(JUAN, "aal2", "personal_training_shift_notice", [ana]);
ok(
  "Juan recibe aviso transparente con su turno vespertino y servicio matutino (sin conteos)",
  notice?.active === true &&
    notice.usual_shift === "evening" &&
    notice.personal_shift === "morning" &&
    notice.morning_end === "12:00" &&
    notice.evening_start === "14:00" &&
    notice.apply_saturdays === true &&
    !("same_shift_count" in notice) &&
    !("events" in notice),
);

await assert.rejects(() => rpcAs(OTHER_TRAINER, "aal2", "personal_training_shift_notice", [ana]), /AUTH/);
await assert.rejects(() => rpcAs(MEMBER, "aal1", "personal_training_shift_notice", [ana]), /AUTH/);
// Otro entrenador con acceso aprobado a Ana pero sin ser el titular personalizado recibe null.
await rpcAs(ADMIN, "aal2", "admin_assign_trainer_client", [OTHER_TRAINER, ana]);
const otherNotice = await rpcAs(OTHER_TRAINER, "aal2", "personal_training_shift_notice", [ana]);
ok("otro entrenador con acceso pero no titular personalizado recibe null", otherNotice === null);

console.log(`\n${checks} comprobaciones PASS (00123 control de turnos personalizados)`);
