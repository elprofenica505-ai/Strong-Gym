-- 00099 · Sesión guiada del cliente (EX-09)
--
-- Qué faltaba: «Mi rutina» guarda el **plan** (qué series, repeticiones y
-- descanso quería hacer el socio) pero no existe en ninguna parte lo que
-- **realmente hizo**: cuántas series completó, con cuántas repeticiones y con
-- cuánto peso, cuándo empezó y cuándo terminó. Sin eso no hay resumen ni
-- historial: cada visita a la sala se pierde al cerrar la pantalla.
--
-- Qué agrega esta migración (sólo suma; no toca tablas ni funciones existentes):
--   · `client_workout_sessions` — una sesión guiada: quién, cuándo empezó y
--     cuándo terminó. **Una abierta por cliente** (índice parcial), como las
--     rutinas asignadas en 00039, para que dos pantallas no graben a la vez.
--   · `client_workout_sets` — cada serie registrada: ejercicio, número de
--     serie, repeticiones y peso en kg (`null` = peso corporal). La serie se
--     identifica por `(sesión, ejercicio, número)`: volver a mandar la misma
--     serie la **corrige**, no duplica.
--   · `client_session_state()`, `client_session_start()`,
--     `client_session_log_set()`, `client_session_unlog_set()` y
--     `client_session_finish()` — el flujo completo de la pantalla: leer
--     (sesión abierta + historial), arrancar, registrar/quitar una serie y
--     terminar con el resumen (duración, ejercicios, series, repeticiones y
--     peso movido).
--
-- Qué NO toca:
--   · `client_exercise_routine` sigue siendo sólo el plan; la sesión no la
--     modifica ni la lee para decidir permisos.
--   · `client_routines` (la que asigna el entrenador) queda intacta: la sesión
--     guiada no la consulta —el socio no depende de nadie para entrenar—.
--   · El catálogo `exercises` sólo se lee para validar y para el nombre del
--     historial.
--
-- Reglas de seguridad (mismas que 00089):
--   · Tablas con RLS y **sin permisos** para `anon` ni `authenticated`: nadie
--     escribe ni lee directo, todo pasa por las funciones.
--   · Las funciones resuelven al cliente con `exercise_routine_client()`
--     (perfil de la sesión); el navegador nunca manda un `client_id`. Una
--     sesión ajena responde `SESSION_NOT_FOUND`, sin filtrar si existe.
--   · `client_session_summary()` es interna: sólo la usan las demás.
--
-- Nota de duración: el resumen calcula `finished_at - started_at`. Una sesión
-- abierta sin series y con más de 12 horas se descarta sola al volver a
-- arrancar (empezada de más, nunca usada), para que el historial no se llene
-- de renglones vacíos ni muestre duraciones absurdas.
--
-- Reversible: `drop table public.client_workout_sets,
-- public.client_workout_sessions cascade;` y las funciones. No se borra ni se
-- migra ningún dato existente.
--
-- NO APLICAR EN PRODUCCIÓN DESDE ESTE ARCHIVO SIN REVISIÓN: la migración se
-- aprueba en el PR y se aplica aparte, como el resto de la serie 000xx.

begin;
set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.gym_clients') is null
     or to_regclass('public.exercises') is null
     or to_regclass('public.client_exercise_routine') is null
     or to_regprocedure('public.exercise_routine_client()') is null then
    raise exception 'SESSION_PREREQUISITE_MISSING';
  end if;
end $$;

-- 1) La sesión: cuándo empezó y cuándo terminó.
create table if not exists public.client_workout_sessions (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.gym_clients(id) on delete cascade,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  constraint client_workout_sessions_order
    check (finished_at is null or finished_at >= started_at)
);

-- Una sola sesión abierta por cliente (el resto se resuelve en la función).
create unique index if not exists client_workout_sessions_one_open_idx
  on public.client_workout_sessions (client_id)
  where finished_at is null;

create index if not exists client_workout_sessions_client_idx
  on public.client_workout_sessions (client_id, started_at desc);

comment on table public.client_workout_sessions is
  'Sesión guiada del cliente: cuándo empezó y terminó. Una abierta por cliente.';
comment on column public.client_workout_sessions.finished_at is
  'null = en curso. Al terminar guarda el resumen; sin series, la sesión se descarta.';

alter table public.client_workout_sessions enable row level security;
revoke all on public.client_workout_sessions from anon, authenticated;

-- 2) Las series realmente hechas.
create table if not exists public.client_workout_sets (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.client_workout_sessions(id) on delete cascade,
  exercise_id text not null references public.exercises(id) on delete cascade,
  set_number  integer not null check (set_number between 1 and 50),
  reps        integer not null check (reps between 1 and 999),
  weight_kg   numeric(6, 2) check (weight_kg is null or weight_kg between 0 and 999.99),
  logged_at   timestamptz not null default now(),
  unique (session_id, exercise_id, set_number)
);

create index if not exists client_workout_sets_session_idx
  on public.client_workout_sets (session_id);

comment on table public.client_workout_sets is
  'Series realmente hechas en una sesión guiada: reps y peso (null = peso corporal).';
comment on column public.client_workout_sets.weight_kg is
  'Peso en kilogramos. null cuando el ejercicio es con el peso del cuerpo.';

alter table public.client_workout_sets enable row level security;
revoke all on public.client_workout_sets from anon, authenticated;

-- 3) Resumen de una sesión (interna: la usan el resto de las funciones).
create or replace function public.client_session_summary(p_session uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
    'sessionId', s.id,
    'startedAt', s.started_at,
    'finishedAt', s.finished_at,
    'durationSeconds', greatest(
      0, (extract(epoch from (s.finished_at - s.started_at)))::int),
    'exercises', coalesce((
      select count(distinct x.exercise_id)::int
      from public.client_workout_sets x where x.session_id = s.id), 0),
    'sets', coalesce((
      select count(*)::int
      from public.client_workout_sets x where x.session_id = s.id), 0),
    'reps', coalesce((
      select sum(x.reps)::int
      from public.client_workout_sets x where x.session_id = s.id), 0),
    'volumeKg', coalesce((
      select sum(x.reps * coalesce(x.weight_kg, 0))
      from public.client_workout_sets x where x.session_id = s.id), 0)::numeric,
    'detail', coalesce((
      select jsonb_agg(jsonb_build_object(
          'exerciseId', d.exercise_id,
          'nameEs', e.name_es,
          'sets', d.n_sets,
          'reps', d.n_reps,
          'volumeKg', d.volume
        ) order by d.first_logged)
      from (
        select x.exercise_id,
               count(*)::int as n_sets,
               sum(x.reps)::int as n_reps,
               sum(x.reps * coalesce(x.weight_kg, 0)) as volume,
               min(x.logged_at) as first_logged
        from public.client_workout_sets x
        where x.session_id = s.id
        group by x.exercise_id
      ) d
      join public.exercises e on e.id = d.exercise_id
    ), '[]'::jsonb)
  ) into v
  from public.client_workout_sessions s
  where s.id = p_session;

  return v;
end $$;

-- Sólo la llaman las funciones de este archivo, siempre como propietario.
revoke all on function public.client_session_summary(uuid)
  from public, anon, authenticated;

-- 4) Leer: sesión abierta (con sus series) + historial de terminadas.
create or replace function public.client_session_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid := public.exercise_routine_client();
  v_open jsonb;
  v_history jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if v_client is null then raise exception 'NO_CLIENT'; end if;

  select jsonb_build_object(
    'id', s.id,
    'startedAt', s.started_at,
    'sets', coalesce((
      select jsonb_agg(jsonb_build_object(
          'exerciseId', x.exercise_id,
          'setNumber', x.set_number,
          'reps', x.reps,
          'weightKg', x.weight_kg,
          'loggedAt', x.logged_at
        ) order by x.logged_at, x.set_number)
      from public.client_workout_sets x where x.session_id = s.id
    ), '[]'::jsonb)
  ) into v_open
  from public.client_workout_sessions s
  where s.client_id = v_client and s.finished_at is null;

  select coalesce(jsonb_agg(public.client_session_summary(s.id)
      order by s.started_at desc), '[]'::jsonb)
    into v_history
  from (
    select s.id, s.started_at
    from public.client_workout_sessions s
    where s.client_id = v_client and s.finished_at is not null
    order by s.started_at desc
    limit 20
  ) s;

  return jsonb_build_object('open', v_open, 'history', v_history);
end $$;

-- 5) Arrancar (o retomar) la sesión abierta.
create or replace function public.client_session_start()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid := public.exercise_routine_client();
  v_open public.client_workout_sessions;
  v_session public.client_workout_sessions;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if v_client is null then raise exception 'NO_CLIENT'; end if;

  select * into v_open
  from public.client_workout_sessions
  where client_id = v_client and finished_at is null;

  if found then
    -- Una sesión abierta sin series y con más de 12 horas no es una sesión:
    -- se descarta y se arranca una de verdad. Con series sí se retoma.
    if not exists (
        select 1 from public.client_workout_sets
        where session_id = v_open.id)
       and v_open.started_at < now() - interval '12 hours' then
      delete from public.client_workout_sessions where id = v_open.id;
    else
      return jsonb_build_object(
        'id', v_open.id,
        'startedAt', v_open.started_at,
        'sets', coalesce((
          select jsonb_agg(jsonb_build_object(
              'exerciseId', x.exercise_id,
              'setNumber', x.set_number,
              'reps', x.reps,
              'weightKg', x.weight_kg,
              'loggedAt', x.logged_at
            ) order by x.logged_at, x.set_number)
          from public.client_workout_sets x where x.session_id = v_open.id
        ), '[]'::jsonb),
        'resumed', true
      );
    end if;
  end if;

  if not exists (
      select 1 from public.client_exercise_routine
      where client_id = v_client) then
    raise exception 'NO_ROUTINE';
  end if;

  begin
    insert into public.client_workout_sessions (client_id)
    values (v_client)
    returning * into v_session;
  exception when unique_violation then
    -- Otra pantalla arrancó entre medio: se retoma la suya.
    select * into v_session
    from public.client_workout_sessions
    where client_id = v_client and finished_at is null;
  end;

  return jsonb_build_object(
    'id', v_session.id,
    'startedAt', v_session.started_at,
    'sets', '[]'::jsonb,
    'resumed', false
  );
end $$;

-- 6) Registrar una serie (o corregir la misma número).
create or replace function public.client_session_log_set(
  p_session uuid,
  p_exercise text,
  p_set integer,
  p_reps integer,
  p_weight numeric default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid := public.exercise_routine_client();
  v_session public.client_workout_sessions;
  v_row public.client_workout_sets;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if v_client is null then raise exception 'NO_CLIENT'; end if;

  select * into v_session
  from public.client_workout_sessions
  where id = p_session;
  if not found or v_session.client_id <> v_client then
    raise exception 'SESSION_NOT_FOUND';
  end if;
  if v_session.finished_at is not null then
    raise exception 'SESSION_CLOSED';
  end if;
  if not exists (select 1 from public.exercises where id = p_exercise) then
    raise exception 'NOT_FOUND';
  end if;
  if p_set is null or p_set not between 1 and 50
     or p_reps is null or p_reps not between 1 and 999
     or (p_weight is not null and p_weight not between 0 and 999.99) then
    raise exception 'INVALID';
  end if;

  insert into public.client_workout_sets (
    session_id, exercise_id, set_number, reps, weight_kg
  ) values (
    v_session.id, p_exercise, p_set, p_reps, p_weight
  )
  on conflict (session_id, exercise_id, set_number) do update set
    reps = excluded.reps,
    weight_kg = excluded.weight_kg,
    logged_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'exerciseId', v_row.exercise_id,
    'setNumber', v_row.set_number,
    'reps', v_row.reps,
    'weightKg', v_row.weight_kg,
    'loggedAt', v_row.logged_at
  );
end $$;

-- 7) Quitar una serie (idempotente: si no estaba, no pasa nada).
create or replace function public.client_session_unlog_set(
  p_session uuid,
  p_exercise text,
  p_set integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid := public.exercise_routine_client();
  v_session public.client_workout_sessions;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if v_client is null then raise exception 'NO_CLIENT'; end if;

  select * into v_session
  from public.client_workout_sessions
  where id = p_session;
  if not found or v_session.client_id <> v_client then
    raise exception 'SESSION_NOT_FOUND';
  end if;
  if v_session.finished_at is not null then
    raise exception 'SESSION_CLOSED';
  end if;

  delete from public.client_workout_sets
  where session_id = v_session.id
    and exercise_id = p_exercise
    and set_number = p_set;

  return jsonb_build_object(
    'exerciseId', p_exercise,
    'setNumber', p_set,
    'removed', true
  );
end $$;

-- 8) Terminar: devuelve el resumen. Sin series, la sesión no se guarda.
create or replace function public.client_session_finish(p_session uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid := public.exercise_routine_client();
  v_session public.client_workout_sessions;
  v_sets integer;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if v_client is null then raise exception 'NO_CLIENT'; end if;

  select * into v_session
  from public.client_workout_sessions
  where id = p_session;
  if not found or v_session.client_id <> v_client then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  -- Terminar dos veces no es un error: se devuelve el resumen de siempre.
  if v_session.finished_at is not null then
    return public.client_session_summary(v_session.id);
  end if;

  select count(*)::int into v_sets
  from public.client_workout_sets
  where session_id = v_session.id;

  if v_sets = 0 then
    -- Nada que resumir: no se llena el historial con una sesión vacía.
    delete from public.client_workout_sessions where id = v_session.id;
    return jsonb_build_object('discarded', true);
  end if;

  update public.client_workout_sessions
  set finished_at = now()
  where id = v_session.id and finished_at is null;

  return public.client_session_summary(v_session.id);
end $$;

-- 9) Permisos: sólo personas con sesión. `anon` no ejecuta nada.
revoke all on function public.client_session_state()
  from public, anon;
revoke all on function public.client_session_start()
  from public, anon;
revoke all on function public.client_session_log_set(uuid, text, integer, integer, numeric)
  from public, anon;
revoke all on function public.client_session_unlog_set(uuid, text, integer)
  from public, anon;
revoke all on function public.client_session_finish(uuid)
  from public, anon;

grant execute on function public.client_session_state()
  to authenticated;
grant execute on function public.client_session_start()
  to authenticated;
grant execute on function public.client_session_log_set(uuid, text, integer, integer, numeric)
  to authenticated;
grant execute on function public.client_session_unlog_set(uuid, text, integer)
  to authenticated;
grant execute on function public.client_session_finish(uuid)
  to authenticated;

notify pgrst, 'reload schema';

commit;
