import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
const migration = readFileSync(new URL("../supabase/migrations/00110_reportes_internos_admin.sql", import.meta.url), "utf8");
await db.exec(`
  create schema auth;
  create role anon nologin;
  create role authenticated nologin;
  create table auth.users (id uuid primary key);
  create table auth.current_user (id uuid, aal text);
  create table public.profiles (id uuid primary key, role text not null);
  create function auth.uid() returns uuid language sql stable as $$select id from auth.current_user limit 1$$;
  create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal', aal) from auth.current_user limit 1$$;
  create function public.is_admin() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
    select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
      and exists(select 1 from public.profiles where id = auth.uid() and role in ('admin', 'superadmin'));
  $$;
  grant usage on schema auth to authenticated, anon;
  grant select on auth.current_user to authenticated, anon;
  grant execute on function auth.uid(), auth.jwt(), public.is_admin() to authenticated, anon;
  grant usage on schema public to authenticated, anon;
`);
await db.exec(migration);
const admin = "10000000-0000-0000-0000-000000000001";
const cashier = "10000000-0000-0000-0000-000000000002";
await db.query("insert into auth.users (id) values ($1), ($2)", [admin, cashier]);
await db.query("insert into public.profiles (id, role) values ($1, 'admin'), ($2, 'cashier')", [admin, cashier]);
await db.query("insert into auth.current_user values ($1, 'aal2')", [admin]);
await db.exec("set role authenticated");
await db.query(`insert into public.internal_reports (created_by, category, title, description, priority)
  values ($1, 'sistema', 'No carga la pantalla', 'Al abrir administración la pantalla queda en blanco.', 'alta')`, [admin]);
const allowedRead = await db.query("select count(*)::int as count from public.internal_reports");
assert.equal(allowedRead.rows[0].count, 1, "admin con aal2 puede crear y leer reportes");
await db.exec("reset role");
await db.query("update auth.current_user set id = $1", [cashier]);
await db.exec("set role authenticated");
const deniedRead = await db.query("select count(*)::int as count from public.internal_reports");
assert.equal(deniedRead.rows[0].count, 0, "caja no puede leer reportes administrativos");
let deniedInsert = false;
try {
  await db.query(`insert into public.internal_reports (created_by, category, title, description, priority)
    values ($1, 'otro', 'Título válido', 'Descripción suficientemente larga.', 'normal')`, [cashier]);
} catch {
  deniedInsert = true;
}
assert.ok(deniedInsert, "caja no puede enviar reportes de administrador");
await db.exec("reset role");
await db.query("update auth.current_user set id = $1, aal = 'aal1'", [admin]);
await db.exec("set role authenticated");
const deniedAalRead = await db.query("select count(*)::int as count from public.internal_reports");
assert.equal(deniedAalRead.rows[0].count, 0, "admin sin MFA no puede consultar reportes");
await db.exec("reset role");
console.log("✅ 00110: acceso de admin/MFA, inserción y lectura bajo RLS verificados; personal no administrador queda bloqueado.");
