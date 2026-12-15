-- 00100 · Entrenamiento personal sobre la ficha/progreso existente.
-- El administrador confirma contratación, configura permisos independientes y turno habitual.
-- Las rutinas personales se guardan junto a las rutinas existentes, sin cerrarlas/reemplazarlas.
begin;
set local lock_timeout = '5s';

-- Dos canales de rutina en la ficha existente: rutina base y rutina personal del entrenador.
alter table public.client_routines add column if not exists routine_type text not null default 'standard';
alter table public.client_routines drop constraint if exists client_routines_routine_type_check;
alter table public.client_routines add constraint client_routines_routine_type_check
  check (routine_type in ('standard', 'personalized'));
drop index if exists public.client_routines_one_active_idx;
create unique index if not exists client_routines_one_active_per_type_idx
  on public.client_routines (client_id, routine_type) where status = 'activa';

create table if not exists public.trainer_work_shifts (
  trainer_id uuid primary key references public.profiles(id) on delete cascade,
  usual_shift text not null check (usual_shift in ('morning', 'evening')),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.trainer_work_shifts enable row level security;
revoke all on public.trainer_work_shifts from public, anon, authenticated;

create table if not exists public.client_personal_training (
  client_id uuid primary key references public.gym_clients(id) on delete cascade,
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  service_active boolean not null default false,
  can_manage_routine boolean not null default false,
  can_manage_goal boolean not null default false,
  can_record_measurements boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.client_personal_training enable row level security;
revoke all on public.client_personal_training from public, anon, authenticated;
grant select on public.client_personal_training, public.trainer_work_shifts to authenticated;
drop policy if exists personal_training_admin_read on public.client_personal_training;
create policy personal_training_admin_read on public.client_personal_training for select to authenticated using (public.is_admin());
drop policy if exists trainer_shift_admin_read on public.trainer_work_shifts;
create policy trainer_shift_admin_read on public.trainer_work_shifts for select to authenticated using (public.is_admin());

create or replace function public.personal_training_can(p_client uuid, p_capability text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() or (
    public.is_trainer() and exists (
      select 1 from public.trainer_client_access a
      join public.client_personal_training p on p.client_id = a.client_id and p.trainer_id = a.trainer_id
      where a.trainer_id = auth.uid() and a.client_id = p_client and a.status = 'approved'
        and p.service_active and case p_capability
          when 'routine' then p.can_manage_routine
          when 'goal' then p.can_manage_goal
          when 'measurement' then p.can_record_measurements
          else false end
    )
  );
$$;

-- El socio ve ambas asignaciones desde su propio progreso; no expone notas internas.
create or replace function public.my_progress()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_client uuid; v_name text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select id, full_name into v_client, v_name from public.gym_clients where profile_id = auth.uid() limit 1;
  if v_client is null then return null; end if;
  return jsonb_build_object(
    'client_name', v_name,
    'ficha_height_cm', (select height_cm from public.gym_clients where id = v_client),
    'measurements', coalesce((select jsonb_agg(jsonb_build_object(
      'measured_on', m.measured_on, 'weight_kg', m.weight_kg, 'height_cm', m.height_cm,
      'values', jsonb_build_object('cintura_cm', m.cintura_cm, 'pecho_cm', m.pecho_cm,
        'biceps_relajado_cm', m.biceps_relajado_cm, 'biceps_contraido_cm', m.biceps_contraido_cm,
        'antebrazo_cm', m.antebrazo_cm, 'gluteo_cm', m.gluteo_cm, 'muslo_cm', m.muslo_cm,
        'pantorrilla_cm', m.pantorrilla_cm)) order by m.measured_on desc, m.created_at desc)
      from (select * from public.body_measurements where client_id = v_client order by measured_on desc, created_at desc limit 200) m), '[]'::jsonb),
    'goal', (select jsonb_build_object('goal_type', g.goal_type, 'other_label', g.other_label,
      'starts_on', g.starts_on, 'target_date', g.target_date, 'target_weight_kg', g.target_weight_kg)
      from public.client_goals g where g.client_id = v_client and g.status = 'activa' limit 1),
    'routine', (select jsonb_build_object('name', r.name, 'days', r.days, 'exercises', r.exercises, 'starts_on', r.starts_on)
      from public.client_routines r where r.client_id = v_client and r.status = 'activa' and r.routine_type = 'standard' limit 1),
    'personal_routine', (select jsonb_build_object('name', r.name, 'days', r.days, 'exercises', r.exercises, 'starts_on', r.starts_on)
      from public.client_routines r where r.client_id = v_client and r.status = 'activa' and r.routine_type = 'personalized' limit 1)
  );
end;
$$;
revoke all on function public.my_progress() from public, anon;
grant execute on function public.my_progress() to authenticated;

create or replace function public.personal_training_status(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_setting public.client_personal_training; v_shift text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not (public.is_admin() or (public.is_trainer() and exists (
    select 1 from public.trainer_client_access a where a.trainer_id = auth.uid() and a.client_id = p_client and a.status = 'approved'
  ))) then raise exception 'AUTH'; end if;
  select * into v_setting from public.client_personal_training where client_id = p_client;
  select usual_shift into v_shift from public.trainer_work_shifts where trainer_id = coalesce(v_setting.trainer_id, auth.uid());
  return jsonb_build_object(
    'active', coalesce(v_setting.service_active, false),
    'routine', public.personal_training_can(p_client, 'routine'),
    'goal', public.personal_training_can(p_client, 'goal'),
    'measurements', public.personal_training_can(p_client, 'measurement'),
    'usual_shift', v_shift,
    'personal_shift', case v_shift when 'morning' then 'evening' when 'evening' then 'morning' else null end
  );
end;
$$;

create or replace function public.admin_set_trainer_shift(p_trainer uuid, p_shift text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if p_shift not in ('morning', 'evening') then raise exception 'INVALID_SHIFT'; end if;
  if not exists(select 1 from public.profiles where id = p_trainer and role = 'trainer') then raise exception 'NOT_FOUND'; end if;
  insert into public.trainer_work_shifts(trainer_id, usual_shift, updated_by, updated_at)
  values (p_trainer, p_shift, auth.uid(), now())
  on conflict (trainer_id) do update set usual_shift = excluded.usual_shift, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

create or replace function public.admin_set_personal_training(
  p_trainer uuid, p_client uuid, p_active boolean, p_routine boolean, p_goal boolean, p_measurements boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if not exists(select 1 from public.profiles where id = p_trainer and role = 'trainer') then raise exception 'NOT_FOUND'; end if;
  if not exists(select 1 from public.gym_clients where id = p_client and status = 'active') then raise exception 'NOT_FOUND'; end if;
  if not exists(select 1 from public.trainer_client_access where trainer_id = p_trainer and client_id = p_client and status = 'approved') then
    raise exception 'ACCESS_NOT_APPROVED';
  end if;
  insert into public.trainer_work_shifts(trainer_id, usual_shift, updated_by, updated_at)
  values (p_trainer, 'morning', auth.uid(), now()) on conflict (trainer_id) do nothing;
  insert into public.client_personal_training(client_id, trainer_id, service_active, can_manage_routine,
    can_manage_goal, can_record_measurements, updated_by, updated_at)
  values (p_client, p_trainer, p_active, p_routine, p_goal, p_measurements, auth.uid(), now())
  on conflict (client_id) do update set trainer_id = excluded.trainer_id, service_active = excluded.service_active,
    can_manage_routine = excluded.can_manage_routine, can_manage_goal = excluded.can_manage_goal,
    can_record_measurements = excluded.can_record_measurements, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- Los entrenadores sólo pueden crear una rutina personal si administración confirma el servicio y permiso.
create or replace function public.set_client_personal_routine(
  p_client uuid, p_name text, p_days text[], p_exercises jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_today date := (now() at time zone 'America/Managua')::date;
begin
  if auth.uid() is null or not public.personal_training_can(p_client, 'routine') then raise exception 'AUTH'; end if;
  update public.client_routines set status = 'cerrada', ends_on = v_today
    where client_id = p_client and routine_type = 'personalized' and status = 'activa';
  insert into public.client_routines(client_id, name, days, exercises, starts_on, assigned_by, routine_type)
  values (p_client, trim(p_name), p_days, p_exercises, v_today, auth.uid(), 'personalized') returning id into v_id;
  return v_id;
end;
$$;

-- La rutina estándar conserva su propio slot; nunca cierra una personalizada.
create or replace function public.set_client_routine(
  p_client uuid, p_name text, p_days text[], p_exercises jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_today date := (now() at time zone 'America/Managua')::date;
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  update public.client_routines set status = 'cerrada', ends_on = v_today
    where client_id = p_client and routine_type = 'standard' and status = 'activa';
  insert into public.client_routines(client_id, name, days, exercises, starts_on, assigned_by, routine_type)
  values (p_client, trim(p_name), p_days, p_exercises, v_today, auth.uid(), 'standard') returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.set_client_goal(
  p_client uuid, p_goal_type text, p_other_label text, p_starts_on date, p_target_date date, p_target_weight numeric)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not (public.is_admin() or public.personal_training_can(p_client, 'goal')) then raise exception 'AUTH'; end if;
  update public.client_goals set status = 'cancelada', closed_at = now() where client_id = p_client and status = 'activa';
  insert into public.client_goals(client_id, goal_type, other_label, starts_on, target_date, target_weight_kg, created_by)
  values (p_client, p_goal_type, nullif(trim(coalesce(p_other_label,'')), ''), p_starts_on, p_target_date, p_target_weight, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_body_measurement(
  p_client uuid, p_measured_on date, p_weight numeric, p_height numeric, p_values jsonb, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not (public.is_admin() or public.is_cashier() or public.personal_training_can(p_client, 'measurement')) then raise exception 'AUTH'; end if;
  if p_values is not null and jsonb_typeof(p_values) <> 'object' then raise exception 'VALUES_INVALID'; end if;
  insert into public.body_measurements(client_id, measured_on, weight_kg, height_cm, cintura_cm, pecho_cm,
    biceps_relajado_cm, biceps_contraido_cm, antebrazo_cm, gluteo_cm, muslo_cm, pantorrilla_cm, notes, recorded_by)
  values (p_client, p_measured_on, p_weight, p_height,
    nullif(p_values->>'cintura_cm','')::numeric, nullif(p_values->>'pecho_cm','')::numeric,
    nullif(p_values->>'biceps_relajado_cm','')::numeric, nullif(p_values->>'biceps_contraido_cm','')::numeric,
    nullif(p_values->>'antebrazo_cm','')::numeric, nullif(p_values->>'gluteo_cm','')::numeric,
    nullif(p_values->>'muslo_cm','')::numeric, nullif(p_values->>'pantorrilla_cm','')::numeric,
    nullif(trim(coalesce(p_notes,'')), ''), auth.uid()) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.personal_training_can(uuid,text), public.personal_training_status(uuid), public.admin_set_trainer_shift(uuid,text),
  public.admin_set_personal_training(uuid,uuid,boolean,boolean,boolean,boolean),
  public.set_client_personal_routine(uuid,text,text[],jsonb) from public, anon;
grant execute on function public.personal_training_status(uuid), public.admin_set_trainer_shift(uuid,text),
  public.admin_set_personal_training(uuid,uuid,boolean,boolean,boolean,boolean),
  public.set_client_personal_routine(uuid,text,text[],jsonb) to authenticated;
revoke all on function public.set_client_goal(uuid,text,text,date,date,numeric),
  public.record_body_measurement(uuid,date,numeric,numeric,jsonb,text) from public, anon;
grant execute on function public.set_client_goal(uuid,text,text,date,date,numeric),
  public.record_body_measurement(uuid,date,numeric,numeric,jsonb,text) to authenticated;
commit;
