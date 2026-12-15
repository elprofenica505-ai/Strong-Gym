-- 00100 · Embudo de ventas: leads de captación (portada, asistente, panel).
--
-- Objetivo: que «la página venda desde el primer momento» — el formulario de
-- clase de prueba de la portada, el asistente web y el personal guardan
-- interesados en UNA tabla con pipeline de estados, sin duplicar por teléfono
-- y con fecha de seguimiento para el equipo.
--
-- Decisiones:
-- * `embudo_guardar_lead` es **idempotente por teléfono**: dos envíos del
--   mismo número producen UN solo lead (upsert atómico por índice único). Si
--   el lead existente estaba «descartado», vuelve a «nuevo» (reapertura).
-- * El teléfono se guarda **sólo con dígitos** (normaliza el RPC); rechaza
--   números de menos de 6 o más de 20 dígitos.
-- * Escritura SÓLO por RPC security definer: ni anon ni authenticated hacen
--   insert/update directo de la tabla. Lectura por RLS: sólo personal con MFA
--   (`crm_is_staff()`). El formulario público pasa por la API, que aplica
--   límite de abuso por IP (00098) antes de llegar acá.
-- * Defensa extra en el propio RPC: `rate_limit_lead` limita cada teléfono a
--   3 altas por hora, aunque alguien llame al RPC directo.
-- * `embudo_marcar` cambia estado/fecha/notas desde el panel, con la misma
--   guardia de personal.
-- * `source` admite 'asistente' desde el día uno (el módulo ARM lo usará).
-- * `next_follow_up` es la base del badge «seguimiento pendiente» del panel.
--
-- Reversión:
--   drop function public.embudo_guardar_lead(text,text,text,text,text,text);
--   drop function public.embudo_marcar(uuid,text,date,text,boolean);
--   drop table public.embudo_leads;

begin;
set local lock_timeout = '5s';

create table if not exists public.embudo_leads (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null check (char_length(full_name) between 2 and 120),
  phone           text not null check (char_length(phone) between 6 and 20),
  email           text check (email is null or char_length(email) between 3 and 180),
  source          text not null default 'landing'
                    check (source in ('landing', 'whatsapp', 'manual', 'asistente')),
  interest        text check (interest is null or char_length(interest) <= 120),
  status          text not null default 'nuevo'
                    check (status in ('nuevo', 'contactado', 'interesado', 'visitado', 'cliente', 'descartado')),
  notes           text not null default '',
  next_follow_up  date,
  locale          text not null default 'es' check (locale in ('es', 'en')),
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.embudo_leads is
  'Interesados capturados (portada/asistente/manual). Idempotentes por teléfono.';
comment on column public.embudo_leads.status is
  'Pipeline: nuevo → contactado → interesado → visitado → cliente (o descartado).';
comment on column public.embudo_leads.next_follow_up is
  'Fecha comprometida de seguimiento; NULL = sin pendiente.';

-- Un teléfono = un lead. Además hace que el upsert del RPC sea atómico.
create unique index if not exists embudo_leads_phone_uniq
  on public.embudo_leads (phone);

create index if not exists embudo_leads_estado_idx
  on public.embudo_leads (status, next_follow_up);
create index if not exists embudo_leads_creado_idx
  on public.embudo_leads (created_at desc);

-- ------------------------------------------------------------ RLS
alter table public.embudo_leads enable row level security;

-- Sólo el personal (con MFA) ve los leads. Nadie escribe directo: la
-- escritura vive en los RPC (definer) que validan por su cuenta.
drop policy if exists embudo_leads_personal_leer on public.embudo_leads;
create policy embudo_leads_personal_leer on public.embudo_leads
  for select to authenticated
  using (public.crm_is_staff());

revoke all on public.embudo_leads from anon, authenticated;
grant select on public.embudo_leads to authenticated;

-- ------------------------------------------------------------ RPC pública
/**
 * Alta (o reapertura) de un lead. Idempotente por teléfono.
 * La llama la API del formulario con límite por IP; también puede llamarla
 * el asistente. `p_source` decide la procedencia del lead.
 */
create or replace function public.embudo_guardar_lead(
  p_full_name text,
  p_phone     text,
  p_email     text default null,
  p_source    text default 'landing',
  p_interest  text default null,
  p_locale    text default 'es'
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '3s'
as $$
declare
  v_name    text := nullif(trim(coalesce(p_full_name, '')), '');
  v_phone   text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_email   text := nullif(trim(coalesce(p_email, '')), '');
  v_source  text := case when p_source in ('landing', 'whatsapp', 'manual', 'asistente')
                         then p_source else 'landing' end;
  v_locale  text := case when p_locale in ('es', 'en') then p_locale else 'es' end;
  v_interest text := nullif(left(trim(coalesce(p_interest, '')), 120), '');
  v_id      uuid;
begin
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'CONTACTO_INVALIDO';
  end if;
  if char_length(v_phone) < 6 or char_length(v_phone) > 20 then
    raise exception 'CONTACTO_INVALIDO';
  end if;
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    v_email := null;
  end if;

  -- Aunque alguien llegue al RPC directo (sin pasar por la API), cada
  -- teléfono sólo puede dar de alta 3 veces por hora.
  if (select coalesce(
        (public.rate_limit_hit(
           'embudo_lead',
           md5(v_phone),
           3, 3600
        ) ->> 'allowed')::boolean, false)) is not true then
    raise exception 'RATE_LIMIT';
  end if;

  insert into public.embudo_leads
    (full_name, phone, email, source, interest, locale)
  values
    (v_name, v_phone, v_email, v_source, v_interest, v_locale)
  on conflict (phone) do update set
    full_name       = excluded.full_name,
    email           = coalesce(excluded.email, public.embudo_leads.email),
    interest        = coalesce(excluded.interest, public.embudo_leads.interest),
    locale          = excluded.locale,
    -- Un descartado que vuelve a escribir reingresa al pipeline.
    status          = case when public.embudo_leads.status = 'descartado'
                           then 'nuevo' else public.embudo_leads.status end,
    updated_at      = now()
  returning id into v_id;

  return v_id;
end;
$$;

-- ------------------------------------------------------------ RPC de panel
/**
 * Cambia el estado (y opcionalmente fecha de seguimiento y notas) de un lead.
 * Sólo personal con MFA; el validador de estado vive acá, no en el cliente.
 */
create or replace function public.embudo_marcar(
  p_id                uuid,
  p_status            text,
  p_next_follow_up    date default null,
  p_notes             text default null,
  p_clear_follow_up   boolean default false
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '3s'
as $$
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;
  if p_status not in ('nuevo', 'contactado', 'interesado', 'visitado', 'cliente', 'descartado') then
    raise exception 'ESTADO_INVALIDO';
  end if;
  if not exists (select 1 from public.embudo_leads where id = p_id) then
    raise exception 'LEAD_NO_ENCONTRADO';
  end if;

  update public.embudo_leads
     set status         = p_status,
         next_follow_up = case
                            when p_clear_follow_up then null
                            else coalesce(p_next_follow_up, next_follow_up)
                          end,
         notes          = coalesce(p_notes, notes),
         updated_at     = now()
   where id = p_id;
end;
$$;

-- ------------------------------------------------------------ Grants
-- El formulario público (anon) sólo puede dar de alta leads vía el RPC; la
-- lectura de la tabla nunca. `embudo_marcar` es sólo para el panel.
revoke all on function public.embudo_guardar_lead(text,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.embudo_guardar_lead(text,text,text,text,text,text)
  to anon, authenticated;

revoke all on function public.embudo_marcar(uuid,text,date,text,boolean)
  from public, anon;
grant execute on function public.embudo_marcar(uuid,text,date,text,boolean)
  to authenticated;

notify pgrst, 'reload schema';

commit;
