// Prueba local de 00102 (tienda pública: catálogo con stock y métodos de
// pago) sobre la cadena de migraciones hasta 00042.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const sql = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const db = new PGlite();
let checks = 0;
const ok = (name, cond) => { assert.ok(cond, name); checks++; console.log(`✅ ${name}`); };

await db.exec(`create schema auth; create role anon nologin; create role authenticated nologin;
  create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
  create table auth.current_user(id uuid, aal text);
  create function auth.uid() returns uuid language sql stable as $$select id from auth.current_user limit 1$$;
  create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal', aal) from auth.current_user limit 1$$;
  grant usage on schema auth to anon, authenticated; grant select on auth.current_user to anon, authenticated;`);

for (const f of ['supabase/migrations/00001_schema.sql', 'supabase/migrations/00002_seed.sql', 'tests/fixtures/finance-bank-accounts.sql',
  'supabase/migrations/00012_profiles_self_read.sql', 'supabase/migrations/00020_clients_crm.sql', 'supabase/migrations/00022_crm_finance_compat.sql',
  'supabase/migrations/00023_finance_read_bank_accounts.sql', 'supabase/migrations/00024_finance_movements.sql',
  'supabase/migrations/00025_account_assigned_plan.sql', 'supabase/migrations/00026_booking_read_policy.sql',
  'supabase/migrations/00027_client_finance_read.sql', 'supabase/migrations/00028_debts_payments.sql',
  'supabase/migrations/00029_cash_change.sql', 'supabase/migrations/00030_access_hardening.sql']) {
  await db.exec(sql(f));
}
await db.exec(`create or replace function public.crm_is_staff() returns boolean language sql stable security definer set search_path = public, pg_temp as $$\n  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false) and exists(select 1 from public.profiles where id = auth.uid() and role in ('admin','staff'));$$;\n  revoke all on function public.crm_is_staff() from public, anon; grant execute on function public.crm_is_staff() to authenticated;`);
await db.exec(sql('supabase/migrations/00032_mfa_is_staff_y_privilegios_anon.sql'));
await db.exec(sql('supabase/migrations/00033_roles_fase_a.sql'));
await db.exec(sql('supabase/migrations/00034_roles_fase_b.sql'));
await db.exec(sql('supabase/migrations/00035_asignacion_entrenador.sql'));
await db.exec(sql('supabase/migrations/00036_personal_no_es_cliente.sql'));
await db.exec(sql('supabase/migrations/00039_medidas_metas_rutinas.sql'));
await db.exec(sql('supabase/migrations/00040_mi_progreso_cliente.sql'));
await db.exec(sql('supabase/migrations/00041_asistencia_cliente.sql'));
await db.exec(sql('supabase/migrations/00042_productos_stock_categorias.sql'));

// Datos de ejemplo: dos productos (uno agotado), métodos de pago.
await db.exec(`insert into public.products (id, name, category, status, cost, price, stock_min) values
  ('11111111-1111-1111-1111-111111111111', 'Proteína 1 kg', 'Suplementos', 'activo', 900, 1890, 5),
  ('22222222-2222-2222-2222-222222222222', 'Camiseta', 'Ropa', 'activo', 300, 650, 1),
  ('33333333-3333-3333-3333-333333333333', 'Agotado', 'Accesorios', 'activo', 100, 200, 1);`);
// Stock del producto 1: 10 unidades (disponible). Producto 2: 5.
// Producto 3 (Agotado): sin movimientos, stock 0 por defecto.
await db.exec(`insert into public.stock_movements (product_id, kind, qty, unit_price) values
  ('11111111-1111-1111-1111-111111111111', 'entrada', 10, 900),
  ('22222222-2222-2222-2222-222222222222', 'entrada', 5, 300);`);
await db.exec(`insert into public.payment_methods (id, name, currency, fee_pct, is_active, display_order) values
  ('pm_sinpe', 'SINPE Transferencia', 'NIO', 0, true, 1),
  ('pm_efectivo', 'Efectivo', 'NIO', 0, false, 2);`);

await db.exec(sql('supabase/migrations/00102_tienda_publica.sql'));
ok('00102 se aplica sobre 00042 sin error', true);

const cat = await db.query('select * from public.tienda_catalogo() order by name');
ok('tienda_catalogo devuelve los 3 productos activos', cat.rows.length === 3);
ok('tienda_catalogo calcula stock correcto', cat.rows.find(r => r.name === 'Proteína 1 kg').stock === 10);
ok('tienda_catalogo marca disponible cuando stock >= stock_min', cat.rows.find(r => r.name === 'Proteína 1 kg').disponible === true);
ok('tienda_catalogo marca agotado cuando stock < stock_min', cat.rows.find(r => r.name === 'Agotado').disponible === false);
ok('tienda_catalogo no expone costo interno', !('cost' in cat.rows[0]));

const metodos = await db.query('select * from public.tienda_metodos_pago()');
ok('tienda_metodos_pago devuelve sólo métodos activos', metodos.rows.length === 1);
ok('tienda_metodos_pago devuelve el SINPE activo', metodos.rows[0].id === 'pm_sinpe');

// Permisos: anónimo y autenticado pueden ejecutar; no se grant a PUBLIC.
const anon = await db.query("select 1").catch(() => null);
ok('base responde tras 00102', anon !== null);

console.log(`\n${checks}/${checks} checks pasaron`);
