-- ============================================================
--  00120_embudo_invitaciones_auth.sql
-- ============================================================
--  Integra `public.embudo_leads` con invitaciones de Supabase Auth:
--    1. Agrega `invited_at` e `invited_user_id` a `embudo_leads` para
--       registrar si un prospecto ya fue invitado y evitar reenvíos
--       automáticos duplicados desde el formulario público.
--    2. Normaliza `email` en minúsculas en `embudo_guardar_lead` y agrega
--       índice parcial sobre `lower(email)`.
--    3. Actualiza `public.crm_profile_created()` para que, cuando nace un
--       perfil `member` (por ejemplo al aceptar/crear una invitación), si
--       ya existe EXACTAMENTE una ficha en `public.gym_clients` con ese
--       mismo correo sin `profile_id` y sin saldo/deuda que requiera
--       conciliación, la vincule en lugar de crear una ficha duplicada.
--       Nunca sobrescribe el teléfono ni el nombre de una ficha previa.
--
--  100% idempotente.
--
--  Reversión manual (no borrar si ya se usa):
--    alter table public.embudo_leads
--      drop column if exists invited_user_id,
--      drop column if exists invited_at;
--    drop index if exists public.embudo_leads_email_idx;
-- ============================================================

begin;
set local lock_timeout = '5s';

alter table public.embudo_leads
  add column if not exists invited_at timestamptz,
  add column if not exists invited_user_id uuid references public.profiles (id) on delete set null;

comment on column public.embudo_leads.invited_at is
  'Fecha y hora de la última invitación de Supabase Auth enviada al prospecto; NULL = aún no invitado.';
comment on column public.embudo_leads.invited_user_id is
  'Perfil creado/asociado al enviar la invitación de Supabase Auth.';

update public.embudo_leads
   set email = lower(trim(email))
 where email is not null
   and email <> lower(trim(email));

create index if not exists embudo_leads_email_idx
  on public.embudo_leads (lower(email))
  where email is not null;

-- Normaliza `email` en minúsculas manteniendo exactamente la misma firma y
-- reglas de idempotencia/rate-limit de 00100_ventas_embudo.sql.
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
  v_name     text := nullif(trim(coalesce(p_full_name, '')), '');
  v_phone    text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_email    text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_source   text := case when p_source in ('landing', 'whatsapp', 'manual', 'asistente')
                          then p_source else 'landing' end;
  v_locale   text := case when p_locale in ('es', 'en') then p_locale else 'es' end;
  v_interest text := nullif(left(trim(coalesce(p_interest, '')), 120), '');
  v_id       uuid;
begin
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'CONTACTO_INVALIDO';
  end if;
  if char_length(v_phone) < 6 or char_length(v_phone) > 20 then
    raise exception 'CONTACTO_INVALIDO';
  end if;
  if v_email is not null and (
    char_length(v_email) > 180
    or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ) then
    v_email := null;
  end if;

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
    full_name  = excluded.full_name,
    email      = coalesce(excluded.email, public.embudo_leads.email),
    interest   = coalesce(excluded.interest, public.embudo_leads.interest),
    locale     = excluded.locale,
    status     = case when public.embudo_leads.status = 'descartado'
                      then 'nuevo' else public.embudo_leads.status end,
    updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.embudo_guardar_lead(text,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.embudo_guardar_lead(text,text,text,text,text,text)
  to anon, authenticated;

-- Evita fichas duplicadas en `gym_clients` cuando el perfil `member` coincide
-- con exactamente una ficha sin vincular y sin saldos pendientes.
create or replace function public.crm_profile_created()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_bd          date;
  v_email       text;
  v_existing_id uuid;
  v_match_count integer := 0;
begin
  if new.role = 'member' then
    begin
      select (raw_user_meta_data ->> 'birth_date')::date
        into v_bd
        from auth.users
       where id = new.id;
    exception when others then
      v_bd := null;
    end;
    if v_bd is not null
       and (v_bd > (now() at time zone 'America/Managua')::date or v_bd < date '1920-01-01')
    then
      v_bd := null;
    end if;

    v_email := nullif(lower(trim(coalesce(new.email, ''))), '');

    if v_email is not null then
      perform pg_advisory_xact_lock(hashtextextended('gym_clients_email:' || v_email, 0));

      select count(*)::integer, (array_agg(gc.id order by gc.created_at asc))[1]
        into v_match_count, v_existing_id
        from public.gym_clients gc
       where gc.profile_id is null
         and lower(trim(coalesce(gc.email, ''))) = v_email;

      if v_match_count = 1
         and v_existing_id is not null
         and not exists (
           select 1 from public.client_debt_balances db where db.client_id = v_existing_id
         )
         and not exists (
           select 1 from public.member_balances mb where mb.member_id = new.id
         )
      then
        update public.gym_clients
           set profile_id = new.id,
               updated_at = now()
         where id = v_existing_id
           and profile_id is null;

        if found then
          insert into public.client_cards (client_id)
          values (v_existing_id)
          on conflict (client_id) do nothing;
          return new;
        end if;
      end if;
    end if;

    insert into public.gym_clients (profile_id, full_name, phone, email, plan_id, birthdate)
    values (
      new.id,
      coalesce(nullif(trim(new.full_name), ''), 'Cliente'),
      new.phone,
      v_email,
      new.plan_id,
      v_bd
    )
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';

commit;
