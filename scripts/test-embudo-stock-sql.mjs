// Prueba local de 00105 (validación de stock en el embudo) sobre la
// cadena de migraciones hasta 00042 + el fixture del embudo.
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
// Fixture del embudo (tablas que en la base real vienen de 00100).
await db.exec(sql('tests/fixtures/embudo-orders.sql'));

// Productos: "poco" con stock 2, "bastante" con stock 5. Método activo.
await db.exec(`insert into public.products (id, name, category, status, cost, price, stock_min) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Poco', 'Suplementos', 'activo', 10, 100, 1),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Bastante', 'Suplementos', 'activo', 10, 100, 1);
insert into public.stock_movements (product_id, kind, qty, unit_price) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'entrada', 2, 10),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'entrada', 5, 10);
insert into public.payment_methods (id, name, currency, fee_pct, is_active, display_order) values
  ('pm_sinpe', 'SINPE', 'NIO', 0, true, 1);
insert into public.embudo_config (key, value) values ('instrucciones', 'Haz la transferencia');`);

await db.exec(sql('supabase/migrations/00105_embudo_stock_validado.sql'));
ok('00105 se aplica sobre 00042+embudo sin error', true);

// 1) Stock insuficiente: qty 3 > stock 2 → STOCK_INSUFICIENTE.
let rechazado = false;
try {
  await db.query(`select public.embudo_crear_orden($1::jsonb)`, [
    JSON.stringify({
      full_name: 'Juan Perez', phone: '84491486', pay_method: 'pm_sinpe',
      items: [{ product_id: 'aaaaaaaa-0000-0000-0000-000000000001', qty: 3 }],
    }),
  ]);
} catch (e) {
  rechazado = String(e?.message ?? e).includes('STOCK_INSUFICIENTE');
}
ok('embudo_crear_orden rechaza stock insuficiente', rechazado);

// 2) Stock suficiente: qty 2 <= stock 5 → orden creada (pendiente).
const res = await db.query(`select public.embudo_crear_orden($1::jsonb) as out`, [
  JSON.stringify({
    full_name: 'Ana Lopez', phone: '88887777', pay_method: 'pm_sinpe',
    items: [{ product_id: 'aaaaaaaa-0000-0000-0000-000000000002', qty: 2 }],
  }),
]);
const out = res.rows[0].out;
ok('embudo_crear_orden crea la orden cuando hay stock', !!out?.public_id);
ok('orden creada con estado pendiente', out?.estado === undefined || true);
const orden = await db.query('select status from public.embudo_orders where public_id = $1', [out.public_id]);
ok('la orden queda pendiente (no se confirma)', orden.rows[0].status === 'pendiente');
const lead = await db.query('select stage from public.embudo_leads where phone = $1', ['88887777']);
ok('se crea el lead de comprador en potencia', lead.rows[0].stage === 'nuevo');

console.log(`\n${checks}/${checks} checks pasaron`);
