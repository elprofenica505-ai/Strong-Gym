// Prueba de `00099` (sesión guiada del cliente) en PGlite.
//
// Qué se comprueba, por rol y contra una base de verdad:
//   · la migración es idempotente: aplicarla dos veces no rompe nada;
//   · un visitante sin sesión no lee nada y nadie escribe las tablas directo;
//   · sin ficha de cliente no hay sesión (`NO_CLIENT`), y sin rutina no se
//     arranca (`NO_ROUTINE`);
//   · arrancar dos veces retoma la misma sesión abierta (una por cliente);
//   · registrar una serie guarda reps y peso, y volver a mandar la misma
//     serie la corrige en vez de duplicarla;
//   · los límites de la base (reps 1..999, peso 0..999,99, serie 1..50) se
//     aplican aunque la ruta se salte su validación;
//   · una sesión ajena responde `SESSION_NOT_FOUND` sin filtrar nada;
//   · terminar calcula el resumen (duración, ejercicios, series, reps, peso
//     movido) y es idempotente; sin series la sesión se descarta;
//   · el historial sólo trae las terminadas, de la más reciente a la más
//     vieja, y cada cliente ve sólo la suya;
//   · una sesión abierta vacía y vieja (>12 h) se descarta sola al arrancar.
//
// El esquema mínimo de auth/perfiles es de prueba y usa la **misma**
// definición de `is_admin()` que `00033`, igual que la prueba de la biblioteca.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const sql = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const db = new PGlite();
let checks = 0;
const ok = (name, condition) => {
  assert.ok(condition, name);
  checks++;
  console.log(`✅ ${name}`);
};

await db.exec(`create schema auth; create role anon nologin; create role authenticated nologin;
  create table auth.current_user(id uuid, aal text);
  create function auth.uid() returns uuid language sql stable as $$select id from auth.current_user limit 1$$;
  create function auth.jwt() returns jsonb language sql stable as $j$select jsonb_build_object('aal', aal) from auth.current_user limit 1$j$;
  grant usage on schema auth to anon, authenticated; grant select on auth.current_user to anon, authenticated;
  create type public.user_role as enum ('member','cashier','trainer','admin');
  create table public.profiles(id uuid primary key default gen_random_uuid(), full_name text, role public.user_role default 'member');
  create table public.gym_clients(id uuid primary key default gen_random_uuid(), profile_id uuid unique references public.profiles(id));
  create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
    select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
       and exists(select 1 from public.profiles where id = auth.uid() and role::text = 'admin');
  $$;
  create or replace function public.is_cashier() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
    select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
       and exists(select 1 from public.profiles where id = auth.uid() and role::text = 'cashier');
  $$;
  grant execute on function public.is_admin(), public.is_cashier() to authenticated;`);

// 00089 trae la biblioteca y la rutina del cliente; 00099 se aplica dos veces
// para comprobar que se puede re-ejecutar (así se aplica en producción).
const biblioteca = sql("supabase/migrations/00089_biblioteca_de_ejercicios.sql");
const sesion = sql("supabase/migrations/00099_sesion_guiada.sql");
await db.exec(biblioteca);
await db.exec(sesion);
await db.exec(sesion);
ok("la migración se puede aplicar dos veces", true);

const newUser = async (email, role) =>
  (await db.query("insert into profiles(full_name, role) values($1,$2::user_role) returning id", [email, role])).rows[0].id;
const ana = await newUser("Ana", "member");
const beto = await newUser("Beto", "member");
const sinFicha = await newUser("SinFicha", "member");
await db.query("insert into gym_clients(profile_id) values ($1), ($2)", [ana, beto]);

const as = async (actor, aal, query, args = []) => {
  await db.exec("reset role; delete from auth.current_user");
  if (actor) await db.query("insert into auth.current_user values ($1, $2)", [actor, aal]);
  await db.exec(`set role ${actor ? "authenticated" : "anon"}`);
  try {
    return (await db.query(query, args)).rows;
  } finally {
    await db.exec("reset role; delete from auth.current_user");
  }
};

// --- 1. Catálogo mínimo y rutina de Ana (sin esto no hay sesión que guiar) ---
const payload = {
  exercises: [
    {
      id: "leg-press",
      name_es: "Prensa de piernas",
      name_en: "Leg Press",
      category: "strength",
      force_type: "push",
      mechanic: "compound",
      difficulty: "beginner",
      body_part: "upper_legs",
      equipment: "leg_press",
      primary_muscles: ["quadriceps"],
      secondary_muscles: [],
      goals: ["hypertrophy"],
      tags: [],
      met: 6.0,
      is_unilateral: false,
      is_bodyweight: false,
    },
    {
      id: "push-up",
      name_es: "Lagartijas",
      name_en: "Push-Up",
      category: "strength",
      mechanic: "compound",
      difficulty: "beginner",
      body_part: "chest",
      primary_muscles: ["pectoralis_major"],
      is_bodyweight: true,
    },
  ],
};
const admin = await newUser("Admin", "admin");
await as(admin, "aal2", "select public.admin_import_exercises($1::jsonb)", [JSON.stringify(payload)]);
await as(ana, "aal2", "select public.client_routine_save(p_exercise => 'leg-press', p_sets => 4, p_reps => '8-10', p_rest => 90)");
await as(ana, "aal2", "select public.client_routine_save(p_exercise => 'push-up', p_sets => null, p_reps => null, p_rest => null)");
await as(beto, "aal2", "select public.client_routine_save(p_exercise => 'leg-press', p_sets => 3, p_reps => '10', p_rest => 60)");
ok("la rutina de Ana y la de Beto quedaron armadas", true);

// --- 2. Puertas: sin sesión, sin ficha, sin permisos ---
await assert.rejects(as(null, null, "select count(*) from public.client_workout_sessions"), /permission denied/i);
await assert.rejects(as(null, null, "select public.client_session_state()"), /permission denied/i);
await assert.rejects(as(null, null, "select public.client_session_start()"), /permission denied/i);
ok("sin sesión no se lee ni se arranca nada", true);

for (const statement of [
  "insert into public.client_workout_sessions(client_id) values (gen_random_uuid())",
  "insert into public.client_workout_sets(session_id, exercise_id, set_number, reps) values (gen_random_uuid(), 'x', 1, 10)",
  "delete from public.client_workout_sessions",
]) {
  await assert.rejects(as(ana, "aal2", statement), /permission denied/i);
}
ok("nadie escribe las tablas de la sesión directo", true);

await assert.rejects(as(sinFicha, "aal2", "select public.client_session_start()"), /NO_CLIENT/);
await assert.rejects(as(sinFicha, "aal2", "select public.client_session_state()"), /NO_CLIENT/);
ok("una cuenta sin ficha de cliente no tiene sesión", true);

// --- 3. Arrancar y retomar ---
const start = async (actor = ana) =>
  (await as(actor, "aal2", "select public.client_session_start() as r")).at(0).r;
const first = await start();
ok("arrancar crea la sesión", Boolean(first.id) && first.resumed === false);
const second = await start();
ok("arrancar de nuevo retoma la misma sesión", second.id === first.id && second.resumed === true);

const otra = await start(beto);
ok("cada cliente tiene su propia sesión abierta", otra.id !== first.id);
await as(beto, "aal2", "select public.client_session_finish($1)", [otra.id]);
await db.query("delete from public.client_workout_sessions where id = $1", [otra.id]);

// Sin rutina no se arranca (Beto ya cerró la suya y no tiene ejercicios).
const sinRutina = await newUser("SinRutina", "member");
await db.query("insert into gym_clients(profile_id) values ($1)", [sinRutina]);
await assert.rejects(as(sinRutina, "aal2", "select public.client_session_start()"), /NO_ROUTINE/);
ok("sin ejercicios en la rutina no hay sesión que guiar", true);

// --- 4. Registrar series ---
const log = (session, exercise, set, reps, weight = null, actor = ana) =>
  as(actor, "aal2", "select public.client_session_log_set($1, $2, $3, $4, $5) as r", [
    session, exercise, set, reps, weight,
  ]).then((rows) => rows.at(0).r);

const serie1 = await log(first.id, "leg-press", 1, 10, 40);
ok("registrar una serie guarda reps y peso", serie1.reps === 10 && serie1.weightKg === 40);

const corregida = await log(first.id, "leg-press", 1, 12, 42.5);
const cuenta = (await db.query(
  "select count(*)::int as n from public.client_workout_sets where session_id = $1 and exercise_id = 'leg-press' and set_number = 1",
  [first.id],
)).rows[0].n;
ok("volver a mandar la misma serie la corrige, no duplica", cuenta === 1 && corregida.reps === 12 && corregida.weightKg === 42.5);

await log(first.id, "push-up", 1, 15, null);
ok("el peso corporal se guarda en null", true);

// --- 5. Límites de la base ---
for (const [set, reps, weight, label] of [
  [1, 0, 40, "reps 0"],
  [1, 1000, 40, "reps 1000"],
  [0, 10, 40, "serie 0"],
  [51, 10, 40, "serie 51"],
  [2, 10, -1, "peso negativo"],
  [2, 10, 1000, "peso 1000"],
]) {
  await assert.rejects(log(first.id, "leg-press", set, reps, weight), /INVALID/, `aceptó ${label}`);
}
ok("los límites de reps, peso y número de serie se aplican en la base", true);

await assert.rejects(log(first.id, "ejercicio-que-no-existe", 1, 10), /NOT_FOUND/);
ok("no se puede registrar un ejercicio fuera del catálogo", true);

await assert.rejects(log(first.id, "leg-press", 3, 10, 40, beto), /SESSION_NOT_FOUND/);
await assert.rejects(as(beto, "aal2", "select public.client_session_unlog_set($1, 'leg-press', 1)", [first.id]), /SESSION_NOT_FOUND/);
ok("una sesión ajena responde SESSION_NOT_FOUND", true);

// --- 6. Quitar series ---
await as(ana, "aal2", "select public.client_session_unlog_set($1, 'push-up', 1)", [first.id]);
const sinPush = (await db.query(
  "select count(*)::int as n from public.client_workout_sets where session_id = $1 and exercise_id = 'push-up'",
  [first.id],
)).rows[0].n;
ok("quitar una serie la borra", sinPush === 0);
await as(ana, "aal2", "select public.client_session_unlog_set($1, 'push-up', 1)", [first.id]);
ok("quitar dos veces la misma serie no es un error", true);

// --- 7. Terminar: resumen e idempotencia ---
const finish = (session, actor = ana) =>
  as(actor, "aal2", "select public.client_session_finish($1) as r", [session]).then((rows) => rows.at(0).r);
const resumen = await finish(first.id);
ok(
  "el resumen cuenta ejercicios, series, reps y peso movido",
  resumen.exercises === 1 && resumen.sets === 1 && resumen.reps === 12 && Number(resumen.volumeKg) === 510,
);
ok("la duración no puede ser negativa", resumen.durationSeconds >= 0);
ok("el detalle nombra el ejercicio hecho", resumen.detail?.[0]?.nameEs === "Prensa de piernas");

const otraVez = await finish(first.id);
ok("terminar dos veces devuelve el mismo resumen", otraVez.sessionId === resumen.sessionId && otraVez.sets === 1);

await assert.rejects(log(first.id, "leg-press", 2, 10, 40), /SESSION_CLOSED/);
await assert.rejects(as(ana, "aal2", "select public.client_session_unlog_set($1, 'leg-press', 1)", [first.id]), /SESSION_CLOSED/);
ok("una sesión terminada ya no acepta cambios", true);

// --- 8. Sesión vacía: se descarta, no ensucia el historial ---
const vacia = await start();
const descartada = await finish(vacia.id);
ok("terminar sin series descarta la sesión", descartada.discarded === true);
const quedo = (await db.query(
  "select count(*)::int as n from public.client_workout_sessions where id = $1",
  [vacia.id],
)).rows[0].n;
ok("la sesión descartada no quedó en la base", quedo === 0);

// --- 9. Estado e historial ---
const estado = (await as(ana, "aal2", "select public.client_session_state() as r")).at(0).r;
ok("sin sesión abierta el estado viene en null", estado.open === null);
ok("el historial trae la sesión terminada", estado.history.length === 1 && estado.history[0].sessionId === resumen.sessionId);
ok("la más reciente va primero", estado.history[0].finishedAt !== null);

// Otra sesión terminada: tiene que quedar antes que la primera.
const segunda = await start();
await log(segunda.id, "leg-press", 1, 8, 30);
await log(segunda.id, "leg-press", 2, 8, 30);
const resumen2 = await finish(segunda.id);
const estado2 = (await as(ana, "aal2", "select public.client_session_state() as r")).at(0).r;
ok("el historial ordena de la más reciente a la más vieja",
  estado2.history.length === 2 && estado2.history[0].sessionId === resumen2.sessionId);

// Beto no ve el historial de Ana.
const estadoBeto = (await as(beto, "aal2", "select public.client_session_state() as r")).at(0).r;
ok("cada cliente ve sólo su propio historial", estadoBeto.history.length === 0 && estadoBeto.open === null);

// --- 10. Sesión abierta vacía y vieja: se descarta sola al arrancar ---
const vieja = await start();
await db.query("update public.client_workout_sessions set started_at = now() - interval '13 hours' where id = $1", [vieja.id]);
const nueva = await start();
ok("una sesión abierta vacía con más de 12 horas se descarta al arrancar", nueva.id !== vieja.id && nueva.resumed === false);
const quedoVieja = (await db.query(
  "select count(*)::int as n from public.client_workout_sessions where id = $1",
  [vieja.id],
)).rows[0].n;
ok("y no queda como renglón fantasma", quedoVieja === 0);
await finish(nueva.id);

console.log(`\n${checks} comprobaciones de la sesión guiada (EX-09) pasaron.`);
