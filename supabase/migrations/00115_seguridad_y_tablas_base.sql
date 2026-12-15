-- ============================================================
--  00115_seguridad_y_tablas_base.sql
-- ============================================================
--  1) Documenta y declara con CREATE TABLE IF NOT EXISTS las 5
--     tablas que existían en producción sin migración previa:
--       · public.app_settings
--       · public.bank_accounts
--       · public.cash_sessions
--       · public.embudo_config
--       · public.embudo_orders
--     (No modifica ni borra datos existentes.)
--  2) Garantiza RLS activado en TODAS las tablas base de `public`.
--  3) Aplica principio de mínimo privilegio (GRANTS) para `anon` y
--     `authenticated` (revoca TRUNCATE, TRIGGER, REFERENCES y
--     escrituras sin política RLS).
--  4) Endurece políticas RLS permisivas (`USING (true)`) en
--     `bank_accounts`, `expense_categories` y `payment_methods`
--     para que sólo el personal (`crm_is_staff()`) pueda leerlas
--     directamente (la tienda pública sigue usando los RPC
--     SECURITY DEFINER `tienda_*`).
--  5) Revoca EXECUTE público en funciones internas de trigger.
--
--  Es 100% idempotente y no re-ejecuta la migración 00049.
-- ============================================================

begin;
set local lock_timeout = '10s';

-- ------------------------------------------------------------
-- 1) Tablas base faltantes en migraciones históricas
-- ------------------------------------------------------------

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create table if not exists public.bank_accounts (
  id text primary key,
  name text not null,
  account_type text not null
    constraint bank_accounts_account_type_check
      check (account_type = any (array['caja_fuerte'::text, 'banco'::text, 'billetera'::text])),
  currency text not null
    constraint bank_accounts_currency_check
      check (currency = any (array['NIO'::text, 'USD'::text])),
  bank_name text,
  account_number text,
  balance numeric not null default 0,
  is_active boolean not null default true,
  display_order integer not null default 0
);

create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  opened_by uuid not null references public.profiles (id) on delete restrict,
  opened_at timestamptz not null default now(),
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz,
  opening_balance_nio numeric not null default 0,
  opening_balance_usd numeric not null default 0,
  closing_balance_nio numeric,
  closing_balance_usd numeric,
  expected_balance_nio numeric,
  expected_balance_usd numeric,
  difference_nio numeric,
  difference_usd numeric,
  notes text,
  open_request_id uuid,
  close_request_id uuid,
  close_notes text,
  approval_status text
    constraint cash_approval_status_chk
      check (approval_status is null or approval_status = any (array['pending'::text, 'approved'::text, 'rejected'::text])),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz
);

create unique index if not exists cash_sessions_one_open_key
  on public.cash_sessions using btree ((true))
  where (closed_at is null);
create unique index if not exists cash_sessions_open_request_key
  on public.cash_sessions using btree (open_request_id)
  where (open_request_id is not null);
create unique index if not exists cash_sessions_close_request_key
  on public.cash_sessions using btree (close_request_id)
  where (close_request_id is not null);
create index if not exists idx_cash_sessions_open
  on public.cash_sessions using btree (opened_at desc)
  where (closed_at is null);

create table if not exists public.embudo_config (
  key text primary key,
  value text not null
    constraint embudo_config_value_check check (length(value) <= 1000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.embudo_orders (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  status text not null default 'pendiente'::text
    constraint embudo_orders_status_check
      check (status = any (array['pendiente'::text, 'por_verificar'::text, 'pagada'::text, 'cancelada'::text])),
  full_name text not null
    constraint embudo_orders_full_name_check
      check (length(btrim(full_name)) >= 2 and length(btrim(full_name)) <= 120),
  phone text not null
    constraint embudo_orders_phone_check
      check (length(btrim(phone)) >= 6 and length(btrim(phone)) <= 40),
  email text
    constraint embudo_orders_email_check check (length(btrim(email)) <= 120)
    constraint embudo_orders_contact_chk check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text),
  member_id uuid references public.profiles (id) on delete set null,
  client_id uuid references public.gym_clients (id) on delete set null,
  plan_id text references public.plans (id) on delete set null,
  plan_name text,
  plan_amount numeric
    constraint embudo_orders_plan_amount_check check (plan_amount is null or plan_amount >= 0::numeric),
  plan_currency text,
  items jsonb not null default '[]'::jsonb,
  total numeric not null
    constraint embudo_orders_total_check check (total >= 0::numeric),
  currency text not null default 'NIO'::text,
  pay_method text not null default 'efectivo_nio'::text
    references public.payment_methods (id) on delete restrict,
  pay_reference text
    constraint embudo_orders_pay_reference_check check (length(pay_reference) <= 120),
  pay_notified_at timestamptz,
  staff_note text
    constraint embudo_orders_staff_note_check check (length(staff_note) <= 500),
  source text not null default 'web'::text
    constraint embudo_orders_source_check
      check (source = any (array['web'::text, 'manual'::text, 'whatsapp'::text])),
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists embudo_orders_pendientes_idx
  on public.embudo_orders using btree (status, created_at desc);
create index if not exists embudo_orders_phone_idx
  on public.embudo_orders using btree (phone);

-- ------------------------------------------------------------
-- 2) RLS obligatorio en TODAS las tablas base de `public`
-- ------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select tablename
    from pg_tables
    where schemaname = 'public'
      and not rowsecurity
  loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 3) Mínimo privilegio en tablas y vistas para `anon` y `authenticated`
-- ------------------------------------------------------------
do $$
declare
  t text;
begin
  -- Nunca conceder TRUNCATE, REFERENCES ni TRIGGER a anon/authenticated en public
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
  loop
    execute format('revoke truncate, references, trigger on table public.%I from public, anon, authenticated', t);
  end loop;

  -- Tablas sin acceso directo para `anon` (todo acceso público usa RPCs SECURITY DEFINER)
  foreach t in array array[
    'app_settings', 'arm_knowledge', 'arm_messages', 'arm_settings', 'arm_threads',
    'bank_accounts', 'cash_sessions', 'coaches', 'embudo_config', 'embudo_orders',
    'expense_categories', 'member_balances', 'payment_methods', 'products',
    'rate_limits', 'transactions'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on table public.%I from anon', t);
    end if;
  end loop;

  -- Tablas/vistas de sólo lectura para `anon`
  foreach t in array array['arm_channels', 'classes', 'plans', 'sessions', 'coaches_public', 'session_occupancy'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on table public.%I from anon', t);
      execute format('grant select on table public.%I to anon', t);
    end if;
  end loop;

  -- Formularios públicos de sólo inserción para `anon`
  foreach t in array array['messages', 'subscribers'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on table public.%I from anon', t);
      execute format('grant insert on table public.%I to anon', t);
    end if;
  end loop;

  -- Ajuste fino de `authenticated` en tablas ARM, vistas y configuración
  foreach t in array array['arm_knowledge', 'arm_messages', 'arm_settings', 'app_settings', 'coaches_public', 'session_occupancy'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on table public.%I from authenticated', t);
      execute format('grant select on table public.%I to authenticated', t);
    end if;
  end loop;

  foreach t in array array['arm_channels', 'arm_threads'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on table public.%I from authenticated', t);
      execute format('grant select, update on table public.%I to authenticated', t);
    end if;
  end loop;

  if to_regclass('public.subscribers') is not null then
    revoke all on table public.subscribers from authenticated;
    grant insert on table public.subscribers to authenticated;
  end if;

  -- Garantizar SELECT autenticado en embudo_* y bank_accounts (las políticas RLS filtran a staff)
  foreach t in array array['bank_accounts', 'embudo_config', 'embudo_orders'] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select on table public.%I to authenticated', t);
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 4) Endurecer políticas RLS excesivamente amplias
-- ------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.crm_is_staff()') is not null then
    if to_regclass('public.bank_accounts') is not null then
      drop policy if exists "Authenticated can read bank_accounts" on public.bank_accounts;
      drop policy if exists "bank_accounts_staff_select_v1" on public.bank_accounts;
      create policy "bank_accounts_staff_select_v1"
        on public.bank_accounts as permissive
        for select to authenticated
        using (public.crm_is_staff());
    end if;

    if to_regclass('public.expense_categories') is not null then
      drop policy if exists "Authenticated can read expense_categories" on public.expense_categories;
      drop policy if exists "expense_categories_staff_select_v1" on public.expense_categories;
      create policy "expense_categories_staff_select_v1"
        on public.expense_categories as permissive
        for select to authenticated
        using (public.crm_is_staff());
    end if;

    if to_regclass('public.payment_methods') is not null then
      drop policy if exists "Authenticated can read payment_methods" on public.payment_methods;
      drop policy if exists "payment_methods_staff_select_v1" on public.payment_methods;
      create policy "payment_methods_staff_select_v1"
        on public.payment_methods as permissive
        for select to authenticated
        using (public.crm_is_staff());
    end if;

    -- Asegurar políticas de lectura sólo-staff en app_settings y embudo_* (instalaciones nuevas)
    if to_regclass('public.app_settings') is not null
       and not exists (
         select 1 from pg_policies where schemaname = 'public' and tablename = 'app_settings' and cmd = 'SELECT'
       ) then
      create policy "app_settings_staff_select_v1"
        on public.app_settings as permissive
        for select to authenticated
        using (public.crm_is_staff());
    end if;

    if to_regclass('public.embudo_config') is not null
       and not exists (
         select 1 from pg_policies where schemaname = 'public' and tablename = 'embudo_config' and cmd = 'SELECT'
       ) then
      create policy "embudo_config_staff_read"
        on public.embudo_config as permissive
        for select to authenticated
        using (public.crm_is_staff());
    end if;

    if to_regclass('public.embudo_orders') is not null
       and not exists (
         select 1 from pg_policies where schemaname = 'public' and tablename = 'embudo_orders' and cmd = 'SELECT'
       ) then
      create policy "embudo_orders_staff_read"
        on public.embudo_orders as permissive
        for select to authenticated
        using (public.crm_is_staff());
    end if;
  end if;

  -- Acotar política de UPDATE en profiles a `authenticated` (en vez de `public`)
  if to_regclass('public.profiles') is not null then
    if exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'profiles' and policyname = 'perfil: editar el propio'
    ) then
      drop policy "perfil: editar el propio" on public.profiles;
      create policy "perfil: editar el propio"
        on public.profiles as permissive
        for update to authenticated
        using (id = (select auth.uid()))
        with check (id = (select auth.uid()));
    end if;
  end if;
end $$;

-- ------------------------------------------------------------
-- 5) Revocar EXECUTE público en funciones internas de trigger
--    (Mantiene `rate_limit_hit`, `arm_*`, `embudo_*`, `tienda_*`
--     que sí se invocan desde la web pública.)
-- ------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.body_measurements_altura_ficha()',
    'public.body_measurements_append_only()',
    'public.exercise_photo_keep()'
  ] loop
    if to_regprocedure(fn) is not null then
      execute format('revoke all on function %s from public, anon, authenticated', fn);
    end if;
  end loop;
end $$;

commit;
