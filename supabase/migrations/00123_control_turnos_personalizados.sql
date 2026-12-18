-- 00123 · Control de turnos para entrenamiento personal (configuración, excepciones y registro).
-- Aditiva e idempotente: no modifica tablas ni funciones financieras ni `crm_check_in`.
--
-- Regla de negocio:
--   - Los socios personalizados pueden entrar en cualquier horario (nunca se bloquean).
--   - El servicio 1-a-1 corresponde al turno contrario al laboral del entrenador.
--   - Administración configura los horarios de corte desde el panel (por defecto 06:00–13:00
--     y 13:00–21:00, solo lunes a viernes) y puede marcar días libres / excepciones.
--   - Las coincidencias (entrada o edición de ficha en pleno turno laboral) se registran
--     únicamente para administración / dueño; Caja, entrenadores y clientes nunca las ven.

begin;
set local lock_timeout = '5s';

-- 1) Configuración global de horarios de turno (fila única id = 1).
create table if not exists public.trainer_shift_settings (
  id integer primary key default 1 check (id = 1),
  morning_start time not null default '06:00',
  morning_end time not null default '13:00',
  evening_start time not null default '13:00',
  evening_end time not null default '21:00',
  apply_saturdays boolean not null default false,
  updated_by uuid null references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint trainer_shift_settings_morning_order check (morning_start < morning_end),
  constraint trainer_shift_settings_evening_order check (evening_start < evening_end),
  constraint trainer_shift_settings_no_overlap check (morning_end <= evening_start)
);

insert into public.trainer_shift_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.trainer_shift_settings enable row level security;
alter table public.trainer_shift_settings force row level security;
revoke all on table public.trainer_shift_settings from public, anon, authenticated;
grant select on table public.trainer_shift_settings to authenticated;

drop policy if exists trainer_shift_settings_admin_read on public.trainer_shift_settings;
create policy trainer_shift_settings_admin_read
  on public.trainer_shift_settings
  for select
  to authenticated
  using (public.is_admin());

-- 2) Excepciones puntuales por entrenador y fecha (día libre, cambio de turno, permiso).
create table if not exists public.trainer_shift_exceptions (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  exception_date date not null,
  reason text not null default '' check (length(reason) <= 200),
  created_by uuid null references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint trainer_shift_exceptions_unique_day unique (trainer_id, exception_date)
);

create index if not exists trainer_shift_exceptions_date_idx
  on public.trainer_shift_exceptions (exception_date desc);

alter table public.trainer_shift_exceptions enable row level security;
alter table public.trainer_shift_exceptions force row level security;
revoke all on table public.trainer_shift_exceptions from public, anon, authenticated;
grant select on table public.trainer_shift_exceptions to authenticated;

drop policy if exists trainer_shift_exceptions_admin_read on public.trainer_shift_exceptions;
create policy trainer_shift_exceptions_admin_read
  on public.trainer_shift_exceptions
  for select
  to authenticated
  using (public.is_admin());

-- 3) Registro neutral de coincidencias (solo lectura para administración; escritura vía service_role).
create table if not exists public.personal_training_overlap_events (
  id uuid primary key default gen_random_uuid(),
  event_kind text not null check (event_kind in (
    'check_in',
    'edit_routine',
    'edit_goal',
    'edit_measurement'
  )),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.gym_clients(id) on delete cascade,
  local_day date not null,
  local_time text not null check (local_time ~ '^\d{2}:\d{2}$'),
  trainer_shift text not null check (trainer_shift in ('morning', 'evening')),
  detected_shift text not null check (detected_shift in ('morning', 'evening')),
  detail text not null default '' check (length(detail) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists personal_training_overlap_pair_day_idx
  on public.personal_training_overlap_events (trainer_id, client_id, local_day desc);

create index if not exists personal_training_overlap_day_idx
  on public.personal_training_overlap_events (local_day desc, created_at desc);

-- Un solo evento de check-in por par (entrenador, socio, día) aunque haya reintentos.
create unique index if not exists personal_training_overlap_checkin_once_idx
  on public.personal_training_overlap_events (trainer_id, client_id, local_day)
  where event_kind = 'check_in';

alter table public.personal_training_overlap_events enable row level security;
alter table public.personal_training_overlap_events force row level security;
revoke all on table public.personal_training_overlap_events from public, anon, authenticated;
grant select on table public.personal_training_overlap_events to authenticated;

drop policy if exists personal_training_overlap_admin_read on public.personal_training_overlap_events;
create policy personal_training_overlap_admin_read
  on public.personal_training_overlap_events
  for select
  to authenticated
  using (public.is_admin());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on table public.trainer_shift_settings to service_role';
    execute 'grant all on table public.trainer_shift_exceptions to service_role';
    execute 'grant all on table public.personal_training_overlap_events to service_role';
  end if;
end $$;

-- 4) RPCs de administración (exigen is_admin(), que valida rol y 2FA).
create or replace function public.admin_set_trainer_shift_settings(
  p_morning_start time,
  p_morning_end time,
  p_evening_start time,
  p_evening_end time,
  p_apply_saturdays boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'AUTH';
  end if;
  if p_morning_start is null or p_morning_end is null
     or p_evening_start is null or p_evening_end is null
     or p_morning_start >= p_morning_end
     or p_evening_start >= p_evening_end
     or p_morning_end > p_evening_start then
    raise exception 'INVALID_HOURS';
  end if;

  insert into public.trainer_shift_settings (
    id, morning_start, morning_end, evening_start, evening_end,
    apply_saturdays, updated_by, updated_at
  )
  values (
    1, p_morning_start, p_morning_end, p_evening_start, p_evening_end,
    coalesce(p_apply_saturdays, false), auth.uid(), now()
  )
  on conflict (id) do update set
    morning_start = excluded.morning_start,
    morning_end = excluded.morning_end,
    evening_start = excluded.evening_start,
    evening_end = excluded.evening_end,
    apply_saturdays = excluded.apply_saturdays,
    updated_by = excluded.updated_by,
    updated_at = now();
end;
$$;

create or replace function public.admin_add_trainer_shift_exception(
  p_trainer uuid,
  p_date date,
  p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
begin
  if not public.is_admin() then
    raise exception 'AUTH';
  end if;
  if p_trainer is null or p_date is null then
    raise exception 'INVALID_DECISION';
  end if;
  if not exists (
    select 1 from public.profiles
     where id = p_trainer and role = 'trainer'
  ) then
    raise exception 'NOT_FOUND';
  end if;

  insert into public.trainer_shift_exceptions (
    trainer_id, exception_date, reason, created_by
  )
  values (p_trainer, p_date, v_reason, auth.uid())
  on conflict (trainer_id, exception_date) do update set
    reason = excluded.reason,
    created_by = excluded.created_by,
    created_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.admin_remove_trainer_shift_exception(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'AUTH';
  end if;
  if p_id is null then
    raise exception 'NOT_FOUND';
  end if;
  delete from public.trainer_shift_exceptions where id = p_id;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
end;
$$;

-- 5) Aviso transparente para el entrenador al abrir la ficha de un socio personalizado.
--    No expone conteos de coincidencias ni eventos de auditoría.
create or replace function public.personal_training_shift_notice(p_client uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_pt public.client_personal_training;
  v_cfg public.trainer_shift_settings;
  v_usual text;
  v_local timestamp := now() at time zone 'America/Managua';
  v_today date;
  v_time time;
  v_dow integer;
  v_current_shift text := null;
  v_has_exception boolean := false;
begin
  if auth.uid() is null then
    raise exception 'AUTH';
  end if;
  if p_client is null then
    return null;
  end if;

  if not (public.is_admin() or (public.is_trainer() and exists (
    select 1 from public.trainer_client_access a
     where a.trainer_id = auth.uid()
       and a.client_id = p_client
       and a.status = 'approved'
  ))) then
    raise exception 'AUTH';
  end if;

  select * into v_pt
    from public.client_personal_training
   where client_id = p_client
     and service_active = true;

  if not found then
    return null;
  end if;

  if public.is_trainer() and v_pt.trainer_id <> auth.uid() then
    return null;
  end if;

  select usual_shift into v_usual
    from public.trainer_work_shifts
   where trainer_id = v_pt.trainer_id;
  v_usual := coalesce(v_usual, 'morning');

  select * into v_cfg
    from public.trainer_shift_settings
   where id = 1;

  v_today := v_local::date;
  v_time := v_local::time;
  v_dow := extract(isodow from v_local)::integer;

  if found and (v_dow between 1 and 5 or (v_dow = 6 and v_cfg.apply_saturdays)) then
    if v_time >= v_cfg.morning_start and v_time < v_cfg.morning_end then
      v_current_shift := 'morning';
    elsif v_time >= v_cfg.evening_start and v_time < v_cfg.evening_end then
      v_current_shift := 'evening';
    end if;
  end if;

  select exists (
    select 1 from public.trainer_shift_exceptions e
     where e.trainer_id = v_pt.trainer_id
       and e.exception_date = v_today
  ) into v_has_exception;

  return jsonb_build_object(
    'active', true,
    'usual_shift', v_usual,
    'personal_shift', case v_usual when 'morning' then 'evening' else 'morning' end,
    'in_work_shift_now', (v_current_shift = v_usual) and not v_has_exception,
    'has_exception_today', v_has_exception,
    'morning_start', to_char(coalesce(v_cfg.morning_start, '06:00'::time), 'HH24:MI'),
    'morning_end', to_char(coalesce(v_cfg.morning_end, '13:00'::time), 'HH24:MI'),
    'evening_start', to_char(coalesce(v_cfg.evening_start, '13:00'::time), 'HH24:MI'),
    'evening_end', to_char(coalesce(v_cfg.evening_end, '21:00'::time), 'HH24:MI'),
    'apply_saturdays', coalesce(v_cfg.apply_saturdays, false)
  );
end;
$$;

revoke all on function
  public.admin_set_trainer_shift_settings(time, time, time, time, boolean),
  public.admin_add_trainer_shift_exception(uuid, date, text),
  public.admin_remove_trainer_shift_exception(uuid),
  public.personal_training_shift_notice(uuid)
  from public, anon, authenticated;

grant execute on function
  public.admin_set_trainer_shift_settings(time, time, time, time, boolean),
  public.admin_add_trainer_shift_exception(uuid, date, text),
  public.admin_remove_trainer_shift_exception(uuid),
  public.personal_training_shift_notice(uuid)
  to authenticated;

notify pgrst, 'reload schema';

commit;
