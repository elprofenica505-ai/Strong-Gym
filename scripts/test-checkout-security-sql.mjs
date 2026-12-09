// Prueba local de las reglas de seguridad del checkout (Alcance 5/6):
// orden vacía, referencia corta, precio manipulado, solo personal
// confirma/rechaza, cancelar no descuenta, doble confirmación idempotente,
// y plan+productos en una misma orden.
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
await db.exec(sql('tests/fixtures/embudo-orders.sql'));
await db.exec(sql('tests/fixtures/embudo-funciones.sql'));

// Stubs observables de las funciones de soporte (no vienen en la cadena hasta 00042).
await db.exec('create table _stub_fin(count int not null default 0); create table _stub_seg(count int not null default 0);');
await db.exec("create or replace function public.plan_validity_terms(p_plan text) returns jsonb language sql security definer set search_path to public, pg_temp as $$ select jsonb_build_object('currency','NIO','amount',2500,'period','month'); $$;");
await db.exec("create or replace function public.finance_record_movement(p_request uuid, p_kind text, p_client uuid, p_amount numeric, p_currency text, p_method text, p_account text, p_concept text, p_fx numeric, p_category text default null) returns uuid language sql security definer set search_path to public, pg_temp as $$ insert into _stub_fin(count) values (1); select gen_random_uuid(); $$;");
await db.exec("create or replace function public.plan_register_segment(p_client uuid, p_plan text, p_amount numeric, p_currency text, p_request uuid, p_transaction uuid, p_source text) returns jsonb language sql security definer set search_path to public, pg_temp as $$ insert into _stub_seg(count) values (1); select jsonb_build_object('ok', true); $$;");

await db.exec(sql('supabase/migrations/00102_tienda_publica.sql'));
await db.exec(sql('supabase/migrations/00103_embudo_stock_validado.sql'));
ok('00102+00103 se aplican sobre la cadena sin error', true);

// Datos: producto, plan, método de pago, cuenta NIO, embudo_config.
await db.exec(`insert into public.products (id, name, category, status, cost, price, stock_min) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Proteína', 'Suplementos', 'activo', 50, 100, 1);
insert into public.stock_movements (product_id, kind, qty, unit_price) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'entrada', 20, 50);
insert into public.plans (id, slug, name_es, name_en, is_active) values
  ('plan-venta-test', 'plan-venta-test', 'Gimnasio mensual', 'Monthly gym', true);
insert into public.payment_methods (id, name, currency, fee_pct, is_active, display_order) values
  ('pm_sinpe', 'SINPE', 'NIO', 0, true, 1);
insert into public.bank_accounts (id, name, account_type, currency, is_active, display_order) values
  ('cta_nio_test', 'Caja de prueba', 'caja_fuerte', 'NIO', true, 1);
insert into public.embudo_config (key, value) values ('instrucciones', 'Haz la transferencia');`);

const makeStaff = async () => {
  const id = (await db.query('insert into auth.users(email, raw_user_meta_data) values ($1,$2) returning id',
    ['admin@test.invalid', JSON.stringify({ full_name: 'Admin' })])).rows[0].id;
  await db.exec('delete from auth.current_user');
  await db.query("update profiles set role = 'admin' where id = $1", [id]);
  await db.query('insert into auth.current_user(id, aal) values ($1, $2)', [id, 'aal2']);
  return id;
};
const staff = await makeStaff();

const crearOrden = (payload) =>
  db.query('select public.embudo_crear_orden($1::jsonb) as out', [JSON.stringify(payload)]);

// 1) Orden vacía rechazada.
let vacia = false;
try { await crearOrden({ full_name: 'Juan', phone: '84491486', pay_method: 'pm_sinpe' }); }
catch (e) { vacia = String(e?.message ?? e).includes('ORDEN_VACIA'); }
ok('orden vacía rechazada (ORDEN_VACIA)', vacia);

// 2) Referencia demasiado corta rechazada.
let refCorta = false;
try {
  await db.query("select public.embudo_informar_pago('PBNOEXISTE', '12')");
} catch (e) { refCorta = String(e?.message ?? e).includes('REFERENCIA_INVALIDA'); }
ok('referencia demasiado corta rechazada', refCorta);

// 3) Precio manipulado no altera el total (el precio viene de la base).
const manip = await crearOrden({
  full_name: 'Ana', phone: '88887777', pay_method: 'pm_sinpe',
  items: [{ product_id: 'bbbbbbbb-0000-0000-0000-000000000001', qty: 2, price: 99999 }],
});
ok('precio manipulado no altera el total', Number(manip.rows[0].out.total) === 200);

// 4) Solo personal confirma (sin staff -> AUTH).
// Temporal: sesion sin staff.
await db.exec('delete from auth.current_user');
let authFail = false;
try {
  await db.query("select public.embudo_confirmar_orden((select id from embudo_orders limit 1))");
} catch (e) { authFail = String(e?.message ?? e).includes('AUTH'); }
ok('solo personal confirma (no-staff -> AUTH)', authFail);
// Restaura la sesion staff para el resto.
await db.query('insert into auth.current_user(id, aal) values ($1, $2)', [staff, 'aal2']);

// 5) Cancelar no crea cobro ni reduce stock.
const c1 = await crearOrden({
  full_name: 'Carlos', phone: '77776666', pay_method: 'pm_sinpe',
  items: [{ product_id: 'bbbbbbbb-0000-0000-0000-000000000001', qty: 2 }],
});
const oid1 = (await db.query('select id from embudo_orders where public_id = $1', [c1.rows[0].out.public_id])).rows[0].id;
await db.query('select public.embudo_cancelar_orden($1)', [oid1]);
const finCancel = (await db.query('select coalesce(sum(count),0)::int as c from _stub_fin')).rows[0].c;
const stkCancel = (await db.query('select count(*)::int as c from stock_movements where kind = \'venta\'')).rows[0].c;
ok('cancelar no crea cobro', finCancel === 0);
ok('cancelar no reduce stock', stkCancel === 0);

// 6) Plan + productos en una misma orden.
const c2 = await crearOrden({
  full_name: 'Daniela', phone: '66665555', pay_method: 'pm_sinpe',
  plan_id: 'plan-venta-test',
  items: [{ product_id: 'bbbbbbbb-0000-0000-0000-000000000001', qty: 1 }],
});
ok('plan+productos: total = plan + producto', Number(c2.rows[0].out.total) === 2600);
const ordenPlan = await db.query('select plan_id, items from embudo_orders where public_id = $1', [c2.rows[0].out.public_id]);
ok('la orden guarda plan_id', ordenPlan.rows[0].plan_id === 'plan-venta-test');
ok('la orden guarda los productos en items', Number(ordenPlan.rows[0].items[0].qty) === 1);

// 7) Doble confirmación no duplica (idempotente).
const o2id = (await db.query('select id from embudo_orders where public_id = $1', [c2.rows[0].out.public_id])).rows[0].id;
await db.query("select public.embudo_informar_pago($1, 'REF123456')", [c2.rows[0].out.public_id]);
await db.query('select public.embudo_confirmar_orden($1)', [o2id]);
const fin1 = (await db.query('select coalesce(sum(count),0)::int as c from _stub_fin')).rows[0].c;
const seg1 = (await db.query('select coalesce(sum(count),0)::int as c from _stub_seg')).rows[0].c;
const stk1 = (await db.query("select count(*)::int as c from stock_movements where kind='venta'")).rows[0].c;
// Confirmar de nuevo.
await db.query('select public.embudo_confirmar_orden($1)', [o2id]);
const fin2 = (await db.query('select coalesce(sum(count),0)::int as c from _stub_fin')).rows[0].c;
const seg2 = (await db.query('select coalesce(sum(count),0)::int as c from _stub_seg')).rows[0].c;
const stk2 = (await db.query("select count(*)::int as c from stock_movements where kind='venta'")).rows[0].c;
// La orden tiene plan + 1 producto: primera confirmación = 2 movimientos
// (1 del plan + 1 del ítem). Idempotencia: la segunda no suma nada.
ok('doble confirmación no duplica cobro', fin1 === 2 && fin2 === 2);
ok('doble confirmación no duplica vigencia', seg1 === 1 && seg2 === 1);
ok('doble confirmación no duplica stock', stk1 === 1 && stk2 === 1);

console.log(`\n${checks}/${checks} checks pasaron`);
