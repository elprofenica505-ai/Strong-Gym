#!/usr/bin/env node
// Prueba PGlite de historial privado de entrenamientos de socios (00127).
import assert from "node:assert/strict";
import { actors, createTestDb, sqlFile } from "./helpers/sql-test-db.mjs";

const MEMBER_1 = "40000000-0000-4000-8000-000000000005";
const MEMBER_2 = "40000000-0000-4000-8000-000000000007";
const TRAINER = "40000000-0000-4000-8000-000000000003";
const migration = "supabase/migrations/00127_seguimiento_entrenamientos_socios.sql";
const db = await createTestDb({
  extra: [
    "supabase/migrations/00099_superadmin.sql",
    "supabase/migrations/00100_entrenamiento_personal.sql",
    "supabase/migrations/00123_control_turnos_personalizados.sql",
    "supabase/migrations/00124_piso_gimnasio_entrenadores.sql",
    migration,
  ],
});
await db.exec(sqlFile(migration)); // idempotencia
const { as, rpcAs } = actors(db);
const row = async (query, args = []) => (await db.query(query, args)).rows[0];
const checks = [];
const ok = (label, condition) => {
  assert.ok(condition, `FAIL: ${label}`);
  checks.push(label);
  console.log(`✅ ${label}`);
};

const createMember = async (id, email, name, birthdate) => {
  await db.query(`insert into auth.users(id, email, raw_user_meta_data) values($1, $2, $3::jsonb)`, [
    id, email, JSON.stringify({ full_name: name, birth_date: birthdate }),
  ]);
  await db.query(`update public.profiles set role = 'member', full_name = $2 where id = $1`, [id, name]);
  const client = await row(`select id from public.gym_clients where profile_id = $1`, [id]);
  await db.query(`update public.gym_clients set status='active', birthdate=$2 where id=$1`, [client.id, birthdate]);
  return client.id;
};

const client1 = await createMember(MEMBER_1, "member-one@example.invalid", "Socio Uno", "1990-04-01");
const client2 = await createMember(MEMBER_2, "member-two@example.invalid", "Socio Dos", "1992-07-02");
const payload = JSON.stringify([
  { name: "Sentadilla", sets: [
    { reps: 10, weightKg: 20, completed: true },
    { reps: 8, weightKg: 25, completed: true },
    { reps: 7, weightKg: null, completed: false },
  ] },
]);

const id = await rpcAs(MEMBER_1, "aal1", "member_workout_record", [
  "Fuerza A", "standard", 45, "Buen control", payload,
]);
ok("socio adulto con ficha activa registra una sesión en aal1", typeof id === "string" && id.length > 0);
const saved = await row(`select client_id, routine_name, routine_type, duration_minutes, notes, exercises from public.member_workout_sessions where id=$1`, [id]);
ok("la sesión conserva duración, notas y series sin alterar la rutina asignada", saved.client_id === client1 && saved.routine_name === "Fuerza A" && saved.duration_minutes === 45 && saved.exercises[0].sets.length === 3);

const history1 = await rpcAs(MEMBER_1, "aal1", "member_workout_history", [20]);
ok("el socio consulta su historial y sus indicadores de constancia", history1.totalSessions === 1 && history1.sessionsLast7Days === 1 && history1.sessions[0].id === id);
const history2 = await rpcAs(MEMBER_2, "aal1", "member_workout_history", [20]);
ok("el historial de otro socio no revela sesiones ajenas", history2.totalSessions === 0 && history2.sessions.length === 0);

await assert.rejects(
  () => rpcAs(TRAINER, "aal1", "member_workout_record", ["Rutina ajena", "personalized", 30, null, payload]),
  /NO_ACTIVE_MEMBER|permission denied/i,
);
ok("entrenador no puede registrar en nombre de un socio", true);
await assert.rejects(
  () => as(MEMBER_1, "aal1", `select * from public.member_workout_sessions`),
  /permission denied|42501/i,
);
ok("el navegador no tiene acceso directo a la tabla privada", true);
await assert.rejects(
  () => rpcAs(MEMBER_1, "aal1", "member_workout_record", ["Rutina", "standard", 20, null, JSON.stringify([{ name: "Press", sets: [{ reps: 10.5, weightKg: 10, completed: true }] }])]),
  /INVALID|22P02/i,
);
for (const invalid of [
  [{ name: "Press", sets: [{ weightKg: 10, completed: true }] }],
  [{ name: "Press", sets: [{ reps: 10, weightKg: 10 }] }],
  [{ name: "", sets: [{ reps: 10, weightKg: 10, completed: true }] }],
  [{ name: "Press", sets: { reps: 10, weightKg: 10, completed: true } }],
]) {
  await assert.rejects(
    () => rpcAs(MEMBER_1, "aal1", "member_workout_record", ["Rutina", "standard", 20, null, JSON.stringify(invalid)]),
    /INVALID/i,
  );
}
ok("la base rechaza series inválidas e incompletas aunque se omita la validación de la API", true);

const minor = "40000000-0000-4000-8000-000000000008";
const minorClient = await createMember(minor, "minor@example.invalid", "Socio Menor", "2015-01-01");
assert.ok(minorClient);
await assert.rejects(
  () => rpcAs(minor, "aal1", "member_workout_record", ["Rutina", "standard", 20, null, payload]),
  /AGE_RESTRICTED/i,
);
ok("la base mantiene la restricción de edad del área de socios", true);

console.log(`\n${checks.length} comprobaciones PASS (00127 seguimiento de entrenamientos)`);
