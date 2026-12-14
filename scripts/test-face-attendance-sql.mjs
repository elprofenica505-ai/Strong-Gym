// Prueba aislada de la migración facial: permisos, opt-in, vigencia y borrado.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const sql = readFileSync(new URL('../supabase/migrations/00115_face_attendance_opt_in_draft.sql', import.meta.url), 'utf8');
let checks = 0;
const ok = (name, value) => { assert.ok(value, name); checks++; console.log(`✅ ${name}`); };
const denied = async (query) => {
  try { await db.query(query); return false; }
  catch (error) { return /FEATURE_DISABLED|permission denied|42501|CONSENT_REQUIRED/.test(`${error.code ?? ''} ${error.message}`); }
};

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users(id uuid primary key);
  create table auth.current_user(id uuid);
  create function auth.uid() returns uuid language sql stable as $$select id from auth.current_user limit 1$$;
  create table public.profiles(id uuid primary key, role text not null);
  create table public.gym_clients(
    id uuid primary key default gen_random_uuid(), profile_id uuid, full_name text not null,
    birthdate date, status text not null default 'active'
  );
  create table public.client_visits(
    id uuid primary key default gen_random_uuid(), client_id uuid not null,
    visited_at timestamptz not null default now(), local_day date not null default current_date,
    source text not null check (source in ('manual','qr')), recorded_by uuid,
    unique(client_id, local_day)
  );
  create table public.test_access(client_id uuid primary key, state text not null);
  create function public.plan_local_today() returns date language sql stable as $$select current_date$$;
  create function public.crm_is_staff() returns boolean language sql stable as $$
    select exists(select 1 from public.profiles where id = auth.uid() and role in ('admin','cashier','trainer'))
  $$;
  create function public.plan_access_state(p_client uuid, p_access text, p_today date) returns jsonb language sql stable as $$
    select jsonb_build_object('state', coalesce((select state from public.test_access where client_id=p_client), 'none'))
  $$;
  grant usage on schema public, auth to anon, authenticated;
`);

await db.exec(sql);
ok('00115 se aplica sin error en PostgreSQL de prueba', true);
const staff = '00000000-0000-0000-0000-000000000001';
const member = '00000000-0000-0000-0000-000000000002';
const noPassMember = '00000000-0000-0000-0000-000000000003';
await db.query('insert into auth.users(id) values ($1), ($2), ($3)', [staff, member, noPassMember]);
await db.query("insert into profiles(id, role) values ($1,'cashier'),($2,'member'),($3,'member')", [staff, member, noPassMember]);
const client = (await db.query("insert into gym_clients(profile_id,full_name,birthdate) values ($1,'PERSONA PRUEBA','2000-01-01') returning id", [member])).rows[0].id;
const noPass = (await db.query("insert into gym_clients(profile_id,full_name,birthdate) values ($1,'SIN PASE','2000-01-01') returning id", [noPassMember])).rows[0].id;
const descriptor = `array_fill(0.1::real, array[128])`;

await db.query('insert into auth.current_user values ($1)', [staff]);
const staffFlag = (await db.query('select public.face_attendance_feature_status() as status')).rows[0].status;
ok('recepción ve que el interruptor SQL está apagado', staffFlag.enabled === false);
await db.exec('delete from auth.current_user');
await db.query('insert into auth.current_user values ($1)', [member]);
const initial = (await db.query('select public.client_face_consent_status() as status')).rows[0].status;
ok('la barrera SQL queda apagada por defecto', initial.feature_enabled === false);
ok('sin activar el piloto no se puede aceptar consentimiento/enrolar', await denied("select public.client_face_accept_consent('face-attendance-draft-v1')"));
await db.exec("update public.face_attendance_feature_flags set enabled=true where feature='face_attendance'");
await db.query("select public.client_face_accept_consent('face-attendance-draft-v1')");
await db.query(`select public.client_face_enroll(${descriptor})`);
const enrolled = (await db.query('select public.client_face_consent_status() as status')).rows[0].status;
ok('el cliente acepta y enrola una plantilla de 128 valores', enrolled.consented && enrolled.enrolled);
ok('authenticated no puede leer la tabla biométrica directamente', !(await db.query("select has_table_privilege('authenticated','public.client_face_templates','select') as allowed")).rows[0].allowed);
ok('anon no puede ejecutar la función de comparación', !(await db.query("select has_function_privilege('anon','public.client_face_check_in(real[])','execute') as allowed")).rows[0].allowed);

await db.query("insert into test_access(client_id,state) values ($1,'active')", [client]);
await db.exec('delete from auth.current_user');
await db.query('insert into auth.current_user values ($1)', [staff]);
const entry = (await db.query(`select public.client_face_check_in(${descriptor}) as result`)).rows[0].result;
ok('coincidencia + vigencia activa registra acceso autorizado', entry.outcome === 'authorized' && entry.already === false);
const duplicate = (await db.query(`select public.client_face_check_in(${descriptor}) as result`)).rows[0].result;
ok('reintentar no duplica la asistencia diaria', duplicate.outcome === 'authorized' && duplicate.already === true);
ok('la fuente de asistencia queda marcada como face', (await db.query("select source from client_visits where client_id=$1", [client])).rows[0].source === 'face');

await db.exec('delete from auth.current_user');
await db.query('insert into auth.current_user values ($1)', [noPassMember]);
await db.query("select public.client_face_accept_consent('face-attendance-draft-v1')");
await db.query(`select public.client_face_enroll(array_fill(0.11::real, array[128]))`);
await db.exec('delete from auth.current_user');
await db.query('insert into auth.current_user values ($1)', [staff]);
const blocked = (await db.query(`select public.client_face_check_in(array_fill(0.11::real, array[128])) as result`)).rows[0].result;
ok('sin pago/vigencia devuelve rechazo y no registra visita', blocked.outcome === 'not_authorized' && blocked.reason === 'no_active_gym_validity' && !(await db.query('select 1 from client_visits where client_id=$1', [noPass])).rows.length);

await db.exec('delete from auth.current_user');
await db.query('insert into auth.current_user values ($1)', [member]);
await db.query('select public.client_face_revoke_consent()');
const revoked = (await db.query('select public.client_face_consent_status() as status')).rows[0].status;
ok('retirar consentimiento borra la plantilla y mantiene historial sin descriptor', !revoked.consented && !revoked.enrolled && !(await db.query('select 1 from client_face_templates where client_id=$1', [client])).rows.length);

console.log(`\n${checks} comprobaciones PASS (00115 asistencia facial opt-in)`);
