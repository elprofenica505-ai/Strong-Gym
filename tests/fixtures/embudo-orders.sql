-- Fixture mínimo del embudo de ventas (tablas) para probar 00103 localmente.
-- En la base real estas tablas vienen de 00100_ventas_embudo (ya aplicada);
-- acá se recrean con el subset de columnas que usan embudo_crear_orden y
-- embudo_confirmar_orden, para que las pruebas de SQL de la migración
-- 00103 sean posibles sin depender de la migración remota.

create table public.embudo_orders (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  full_name text not null,
  phone text not null,
  email text,
  member_id uuid,
  client_id uuid,
  plan_id text,
  plan_name text,
  plan_amount numeric,
  plan_currency text,
  items jsonb not null default '[]'::jsonb,
  total numeric(12,2) not null default 0,
  currency text not null default 'NIO',
  pay_method text,
  pay_reference text,
  pay_notified_at timestamptz,
  staff_note text,
  source text,
  confirmed_by uuid,
  confirmed_at timestamptz,
  status text not null default 'pendiente',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.embudo_leads (
  id uuid primary key default gen_random_uuid(),
  full_name text,
  phone text not null unique,
  email text,
  source text,
  interest text,
  stage text not null default 'nuevo',
  client_id uuid,
  order_id uuid,
  notes text,
  next_follow_up timestamptz,
  last_touch timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.embudo_config (
  key text primary key,
  value text
);
