-- 00124 · Piso del gimnasio (socios generales) vs. Mis personalizados para entrenadores.
-- Aditiva e idempotente: no modifica migraciones anteriores, no agrega triggers ni toca finanzas.
--
-- Reglas (A / A / A):
--   1) Piso del gimnasio: el entrenador con 2FA ve todos los socios ACTIVOS (sin teléfono,
--      correo, notas médicas, precios, pagos ni deudas) con nombre, plan (solo nombre),
--      asistencia hoy, visitas en 30 días y última fecha de medición.
--   2) Con un socio de piso (NO personalizado): el entrenador puede leer asistencia,
--      medidas, meta y rutina estándar, y **solo registrar nuevas medidas** (inmutables,
--      con `recorded_by = auth.uid()`). No cambia metas, rutinas ni altura de ficha.
--   3) Rutina personalizada privada: una rutina `routine_type = 'personalized'` solo la ve
--      administración, caja o el entrenador titular cuyo servicio personal está activo
--      y aprobado (otro entrenador nunca la lee). El propio socio la sigue viendo vía
--      `my_progress()`.

begin;
set local lock_timeout = '5s';

-- 1) Lectura de progreso para entrenadores: cualquier socio ACTIVO (nunca inactivo/congelado).
--    `gym_clients` sigue bloqueada por RLS para entrenadores, así que jamás ven contacto ni notas.
create or replace function public.progress_can_read_client(p_client uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_admin()
      or public.is_cashier()
      or (
        public.is_trainer()
        and exists (
          select 1 from public.gym_clients c
           where c.id = p_client
             and c.status = 'active'
        )
      );
$$;

-- 2) Quién puede leer la rutina personalizada (`routine_type = 'personalized'`) de un socio.
create or replace function public.trainer_can_read_personalized_routine(p_client uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_admin()
      or public.is_cashier()
      or (
        public.is_trainer()
        and exists (
          select 1
            from public.client_personal_training p
            join public.trainer_client_access a
              on a.client_id = p.client_id
             and a.trainer_id = p.trainer_id
           where p.client_id = p_client
             and p.trainer_id = auth.uid()
             and p.service_active = true
             and a.status = 'approved'
        )
      );
$$;

-- Actualizar política de lectura de `client_routines` para ocultar rutinas personalizadas ajenas.
drop policy if exists client_routines_read on public.client_routines;
create policy client_routines_read
  on public.client_routines
  for select
  to authenticated
  using (
    public.progress_can_read_client(client_id)
    and (
      routine_type <> 'personalized'
      or public.trainer_can_read_personalized_routine(client_id)
    )
  );

-- 3) Mediciones en piso: cualquier entrenador con 2FA puede registrar una NUEVA medición
--    para cualquier socio ACTIVO (nunca editar ni borrar mediciones previas).
create or replace function public.record_body_measurement(
  p_client uuid,
  p_measured_on date,
  p_weight numeric,
  p_height numeric,
  p_values jsonb,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not (
    public.is_admin()
    or public.is_cashier()
    or (
      public.is_trainer()
      and exists (
        select 1 from public.gym_clients c
         where c.id = p_client
           and c.status = 'active'
      )
    )
  ) then
    raise exception 'AUTH';
  end if;

  if p_values is not null and jsonb_typeof(p_values) <> 'object' then
    raise exception 'VALUES_INVALID';
  end if;

  insert into public.body_measurements (
    client_id, measured_on, weight_kg, height_cm, cintura_cm, pecho_cm,
    biceps_relajado_cm, biceps_contraido_cm, antebrazo_cm, gluteo_cm, muslo_cm, pantorrilla_cm,
    notes, recorded_by
  )
  values (
    p_client, p_measured_on, p_weight, p_height,
    nullif(p_values->>'cintura_cm', '')::numeric,
    nullif(p_values->>'pecho_cm', '')::numeric,
    nullif(p_values->>'biceps_relajado_cm', '')::numeric,
    nullif(p_values->>'biceps_contraido_cm', '')::numeric,
    nullif(p_values->>'antebrazo_cm', '')::numeric,
    nullif(p_values->>'gluteo_cm', '')::numeric,
    nullif(p_values->>'muslo_cm', '')::numeric,
    nullif(p_values->>'pantorrilla_cm', '')::numeric,
    nullif(trim(coalesce(p_notes, '')), ''),
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- 4) Lista de piso para el panel del entrenador (todos los socios ACTIVOS, cero PII ni dinero).
create or replace function public.trainer_floor_roster()
returns table (
  client_id uuid,
  full_name text,
  plan_name text,
  visits_30d integer,
  visited_today boolean,
  last_measured_on date,
  is_my_personalized boolean,
  is_assigned boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'America/Managua')::date;
begin
  if not public.is_trainer() then
    raise exception 'AUTH';
  end if;

  return query
    select
      c.id as client_id,
      c.full_name,
      pl.name_es as plan_name,
      (
        select count(*)::int
          from public.client_visits v
         where v.client_id = c.id
           and v.local_day > v_today - 30
           and v.local_day <= v_today
      ) as visits_30d,
      exists (
        select 1
          from public.client_visits v
         where v.client_id = c.id
           and v.local_day = v_today
      ) as visited_today,
      (
        select max(m.measured_on)
          from public.body_measurements m
         where m.client_id = c.id
      ) as last_measured_on,
      exists (
        select 1
          from public.client_personal_training pt
          join public.trainer_client_access a
            on a.client_id = pt.client_id
           and a.trainer_id = pt.trainer_id
         where pt.client_id = c.id
           and pt.trainer_id = auth.uid()
           and pt.service_active = true
           and a.status = 'approved'
      ) as is_my_personalized,
      exists (
        select 1
          from public.trainer_client_access a
         where a.client_id = c.id
           and a.trainer_id = auth.uid()
           and a.status = 'approved'
      ) as is_assigned
    from public.gym_clients c
    left join public.plans pl on pl.id = c.plan_id
   where c.status = 'active'
   order by lower(c.full_name);
end;
$$;

-- 5) Encabezado mínimo de un socio activo al abrir `/panel/progreso/[id]` como entrenador.
--    No expone teléfono, correo, fecha de nacimiento, notas médicas ni montos.
create or replace function public.trainer_floor_client(p_client uuid)
returns table (
  client_id uuid,
  full_name text,
  plan_name text,
  height_cm numeric,
  is_my_personalized boolean,
  is_assigned boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_trainer() then
    raise exception 'AUTH';
  end if;
  if p_client is null then
    return;
  end if;

  return query
    select
      c.id as client_id,
      c.full_name,
      pl.name_es as plan_name,
      c.height_cm,
      exists (
        select 1
          from public.client_personal_training pt
          join public.trainer_client_access a
            on a.client_id = pt.client_id
           and a.trainer_id = pt.trainer_id
         where pt.client_id = c.id
           and pt.trainer_id = auth.uid()
           and pt.service_active = true
           and a.status = 'approved'
      ) as is_my_personalized,
      exists (
        select 1
          from public.trainer_client_access a
         where a.client_id = c.id
           and a.trainer_id = auth.uid()
           and a.status = 'approved'
      ) as is_assigned
    from public.gym_clients c
    left join public.plans pl on pl.id = c.plan_id
   where c.id = p_client
     and c.status = 'active'
   limit 1;
end;
$$;

revoke all on function
  public.progress_can_read_client(uuid),
  public.trainer_can_read_personalized_routine(uuid),
  public.record_body_measurement(uuid, date, numeric, numeric, jsonb, text),
  public.trainer_floor_roster(),
  public.trainer_floor_client(uuid)
  from public, anon, authenticated;

grant execute on function
  public.progress_can_read_client(uuid),
  public.trainer_can_read_personalized_routine(uuid),
  public.record_body_measurement(uuid, date, numeric, numeric, jsonb, text),
  public.trainer_floor_roster(),
  public.trainer_floor_client(uuid)
  to authenticated;

notify pgrst, 'reload schema';

commit;
