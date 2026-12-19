-- 00127 · Registro de entrenamientos del socio.
-- Historial privado: el socio registra su sesión sin modificar la rutina oficial
-- del entrenador. No toca pagos, asistencia ni mediciones corporales.
begin;
set local lock_timeout = '5s';

create table if not exists public.member_workout_sessions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gym_clients(id) on delete restrict,
  routine_name text not null check (length(btrim(routine_name)) between 1 and 120),
  routine_type text not null check (routine_type in ('standard', 'personalized', 'personal')),
  performed_at timestamptz not null default now(),
  duration_minutes smallint check (duration_minutes is null or duration_minutes between 1 and 360),
  notes text check (notes is null or length(notes) <= 500),
  exercises jsonb not null check (jsonb_typeof(exercises) = 'array' and jsonb_array_length(exercises) between 1 and 40),
  created_at timestamptz not null default now()
);

create index if not exists member_workout_sessions_client_date_idx
  on public.member_workout_sessions (client_id, performed_at desc);

alter table public.member_workout_sessions enable row level security;
revoke all on public.member_workout_sessions from public, anon, authenticated;

-- No hay permisos de tabla para el navegador. Las funciones SECURITY DEFINER
-- resuelven siempre la ficha de la sesión actual; nunca reciben client_id.
create or replace function public.member_workout_record(
  p_routine_name text,
  p_routine_type text,
  p_duration_minutes integer,
  p_notes text,
  p_exercises jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_id uuid;
  v_exercise jsonb;
  v_set jsonb;
  v_weight numeric;
  v_reps numeric;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select c.id into v_client
    from public.gym_clients c
    join public.profiles p on p.id = c.profile_id
   where c.profile_id = auth.uid()
     and c.status = 'active'
     and p.role::text = 'member'
   limit 1;
  if v_client is null then raise exception 'NO_ACTIVE_MEMBER'; end if;
  if public.my_age_status() <> 'adult' then raise exception 'AGE_RESTRICTED'; end if;
  if p_routine_name is null or length(btrim(p_routine_name)) not between 1 and 120 then raise exception 'INVALID'; end if;
  if p_routine_type is null or p_routine_type not in ('standard', 'personalized', 'personal') then raise exception 'INVALID'; end if;
  if p_duration_minutes is not null and p_duration_minutes not between 1 and 360 then raise exception 'INVALID'; end if;
  if p_notes is not null and length(p_notes) > 500 then raise exception 'INVALID'; end if;
  if p_exercises is null or jsonb_typeof(p_exercises) is distinct from 'array' then raise exception 'INVALID'; end if;
  if jsonb_array_length(p_exercises) not between 1 and 40 then raise exception 'INVALID'; end if;

  for v_exercise in select value from jsonb_array_elements(p_exercises)
  loop
    if jsonb_typeof(v_exercise) is distinct from 'object'
       or jsonb_typeof(v_exercise->'name') is distinct from 'string'
       or length(btrim(coalesce(v_exercise->>'name', ''))) not between 1 and 120
       or jsonb_typeof(v_exercise->'sets') is distinct from 'array' then
      raise exception 'INVALID';
    end if;
    if jsonb_array_length(v_exercise->'sets') not between 1 and 20 then raise exception 'INVALID'; end if;
    for v_set in select value from jsonb_array_elements(v_exercise->'sets')
    loop
      if jsonb_typeof(v_set) is distinct from 'object'
         or jsonb_typeof(v_set->'reps') is distinct from 'number'
         or (v_set ? 'weightKg' and v_set->'weightKg' <> 'null'::jsonb and jsonb_typeof(v_set->'weightKg') is distinct from 'number')
         or not (v_set ? 'completed')
         or jsonb_typeof(v_set->'completed') is distinct from 'boolean' then
        raise exception 'INVALID';
      end if;
      v_reps := (v_set->>'reps')::numeric;
      if v_reps not between 0 and 1000 or trunc(v_reps) <> v_reps then raise exception 'INVALID'; end if;
      if v_set ? 'weightKg' and v_set->'weightKg' <> 'null'::jsonb then
        v_weight := (v_set->>'weightKg')::numeric;
        if v_weight not between 0 and 1000 then raise exception 'INVALID'; end if;
      end if;
    end loop;
  end loop;

  insert into public.member_workout_sessions(client_id, routine_name, routine_type, duration_minutes, notes, exercises)
  values (v_client, btrim(p_routine_name), p_routine_type, p_duration_minutes,
    nullif(btrim(coalesce(p_notes, '')), ''), p_exercises)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.member_workout_history(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 50));
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select c.id into v_client
    from public.gym_clients c
    join public.profiles p on p.id = c.profile_id
   where c.profile_id = auth.uid() and p.role::text = 'member'
   limit 1;
  if v_client is null or public.my_age_status() <> 'adult' then
    return jsonb_build_object('sessions', '[]'::jsonb, 'totalSessions', 0, 'sessionsLast7Days', 0);
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'routineName', s.routine_name,
        'routineType', s.routine_type,
        'performedAt', s.performed_at,
        'durationMinutes', s.duration_minutes,
        'notes', s.notes,
        'exercises', s.exercises
      ) order by s.performed_at desc)
      from (select * from public.member_workout_sessions
             where client_id = v_client order by performed_at desc limit v_limit) s
    ), '[]'::jsonb),
    'totalSessions', (select count(*) from public.member_workout_sessions where client_id = v_client),
    'sessionsLast7Days', (select count(*) from public.member_workout_sessions
      where client_id = v_client and performed_at >= now() - interval '7 days')
  );
end;
$$;

revoke all on function public.member_workout_record(text, text, integer, text, jsonb) from public, anon;
revoke all on function public.member_workout_history(integer) from public, anon;
grant execute on function public.member_workout_record(text, text, integer, text, jsonb) to authenticated;
grant execute on function public.member_workout_history(integer) to authenticated;

commit;
