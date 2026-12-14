-- 00115 — Prototipo opt-in de asistencia facial (DESACTIVADO por defecto en la app).
-- No aplicar a producción hasta que el gimnasio apruebe el texto legal, el umbral
-- de reconocimiento, la prueba anti-suplantación y el procedimiento de baja.
-- Sólo se conserva el descriptor numérico; nunca se sube ni almacena una imagen.
begin;
set local lock_timeout = '5s';

create table if not exists public.client_face_consent_events (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.gym_clients(id) on delete cascade,
  consent_version text not null check (char_length(consent_version) between 1 and 80),
  action text not null check (action in ('accepted', 'revoked')),
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists client_face_consent_events_client_idx
  on public.client_face_consent_events (client_id, created_at desc);

create table if not exists public.client_face_templates (
  client_id uuid primary key references public.gym_clients(id) on delete cascade,
  descriptor real[] not null check (array_length(descriptor, 1) = 128),
  consent_version text not null check (char_length(consent_version) between 1 and 80),
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Segunda barrera de apagado independiente del env de la aplicación.
create table if not exists public.face_attendance_feature_flags (
  feature text primary key check (feature = 'face_attendance'),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.face_attendance_feature_flags(feature, enabled)
values ('face_attendance', false)
on conflict (feature) do nothing;

alter table public.face_attendance_feature_flags enable row level security;
revoke all on public.face_attendance_feature_flags from public, anon, authenticated;
alter table public.client_face_consent_events enable row level security;
alter table public.client_face_templates enable row level security;
revoke all on public.client_face_consent_events, public.client_face_templates from public, anon, authenticated;

-- La columna registra el mecanismo de asistencia existente o el nuevo prototipo.
alter table public.client_visits drop constraint if exists client_visits_source_check;
alter table public.client_visits
  add constraint client_visits_source_check check (source in ('manual', 'qr', 'face'));

create or replace function public.face_attendance_feature_status()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  return jsonb_build_object(
    'enabled', exists(select 1 from public.face_attendance_feature_flags where feature = 'face_attendance' and enabled)
  );
end;
$$;

create or replace function public.client_face_consent_status()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_action text;
  v_version text;
begin
  select c.id into v_client
    from public.gym_clients c
    join public.profiles p on p.id = c.profile_id
   where p.id = auth.uid() and p.role::text = 'member';
  if v_client is null then raise exception 'CLIENT_NOT_FOUND'; end if;

  select e.action, e.consent_version into v_action, v_version
    from public.client_face_consent_events e
   where e.client_id = v_client
   order by e.created_at desc, e.id desc
   limit 1;

  return jsonb_build_object(
    'feature_enabled', exists(select 1 from public.face_attendance_feature_flags where feature = 'face_attendance' and enabled),
    'consented', coalesce(v_action = 'accepted', false),
    'enrolled', exists(select 1 from public.client_face_templates t where t.client_id = v_client),
    'version', v_version
  );
end;
$$;

create or replace function public.client_face_accept_consent(p_version text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_birthdate date;
  v_status text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not exists(select 1 from public.face_attendance_feature_flags where feature = 'face_attendance' and enabled) then raise exception 'FEATURE_DISABLED'; end if;
  if p_version is distinct from 'face-attendance-draft-v1' then raise exception 'CONSENT_VERSION'; end if;

  select c.id, c.birthdate, c.status into v_client, v_birthdate, v_status
    from public.gym_clients c
    join public.profiles p on p.id = c.profile_id
   where p.id = auth.uid() and p.role::text = 'member'
   for update of c;
  if v_client is null then raise exception 'CLIENT_NOT_FOUND'; end if;
  if v_birthdate is null or v_birthdate > (public.plan_local_today() - interval '18 years')::date then
    raise exception 'AGE_RESTRICTED';
  end if;
  if v_status <> 'active' then raise exception 'INACTIVE'; end if;

  insert into public.client_face_consent_events(client_id, consent_version, action, actor_id)
  values (v_client, p_version, 'accepted', auth.uid());

  return jsonb_build_object('consented', true, 'version', p_version);
end;
$$;

create or replace function public.client_face_enroll(p_descriptor real[])
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_birthdate date;
  v_status text;
  v_version text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not exists(select 1 from public.face_attendance_feature_flags where feature = 'face_attendance' and enabled) then raise exception 'FEATURE_DISABLED'; end if;
  if p_descriptor is null or array_lower(p_descriptor, 1) <> 1 or array_length(p_descriptor, 1) <> 128
     or exists(select 1 from unnest(p_descriptor) as x where x is null or x < -2 or x > 2) then
    raise exception 'INVALID_DESCRIPTOR';
  end if;

  select c.id, c.birthdate, c.status into v_client, v_birthdate, v_status
    from public.gym_clients c
    join public.profiles p on p.id = c.profile_id
   where p.id = auth.uid() and p.role::text = 'member'
   for update of c;
  if v_client is null then raise exception 'CLIENT_NOT_FOUND'; end if;
  if v_birthdate is null or v_birthdate > (public.plan_local_today() - interval '18 years')::date then
    raise exception 'AGE_RESTRICTED';
  end if;
  if v_status <> 'active' then raise exception 'INACTIVE'; end if;

  select e.consent_version into v_version
    from public.client_face_consent_events e
   where e.client_id = v_client and e.action = 'accepted'
     and not exists (
       select 1 from public.client_face_consent_events later
        where later.client_id = e.client_id
          and (later.created_at, later.id) > (e.created_at, e.id)
     )
   order by e.created_at desc, e.id desc
   limit 1;
  if v_version is distinct from 'face-attendance-draft-v1' then raise exception 'CONSENT_REQUIRED'; end if;

  insert into public.client_face_templates(client_id, descriptor, consent_version)
  values (v_client, p_descriptor, v_version)
  on conflict (client_id) do update
    set descriptor = excluded.descriptor,
        consent_version = excluded.consent_version,
        enrolled_at = now(),
        updated_at = now();

  return jsonb_build_object('enrolled', true, 'version', v_version);
end;
$$;

create or replace function public.client_face_revoke_consent()
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_action text;
  v_version text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select c.id into v_client
    from public.gym_clients c
    join public.profiles p on p.id = c.profile_id
   where p.id = auth.uid() and p.role::text = 'member'
   for update of c;
  if v_client is null then raise exception 'CLIENT_NOT_FOUND'; end if;

  select e.action, e.consent_version into v_action, v_version
    from public.client_face_consent_events e
   where e.client_id = v_client
   order by e.created_at desc, e.id desc limit 1;
  delete from public.client_face_templates where client_id = v_client;
  if v_action = 'accepted' then
    insert into public.client_face_consent_events(client_id, consent_version, action, actor_id)
    values (v_client, v_version, 'revoked', auth.uid());
  end if;
  return jsonb_build_object('consented', false, 'enrolled', false);
end;
$$;

create or replace function public.client_face_check_in(p_descriptor real[])
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid;
  v_distance double precision;
  v_next_distance double precision;
  v_name text;
  v_status text;
  v_access jsonb;
  v_visit uuid;
  v_already boolean := false;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if not exists(select 1 from public.face_attendance_feature_flags where feature = 'face_attendance' and enabled) then raise exception 'FEATURE_DISABLED'; end if;
  if p_descriptor is null or array_lower(p_descriptor, 1) <> 1 or array_length(p_descriptor, 1) <> 128
     or exists(select 1 from unnest(p_descriptor) as x where x is null or x < -2 or x > 2) then
    raise exception 'INVALID_DESCRIPTOR';
  end if;

  select q.client_id, q.distance into v_client, v_distance
    from (
      select t.client_id,
             sqrt(sum(power(t.descriptor[i]::double precision - p_descriptor[i]::double precision, 2))) as distance
        from public.client_face_templates t
        cross join generate_series(1, 128) as i
       group by t.client_id
       order by distance
       limit 1
    ) q;
  if v_client is null or v_distance > 0.48 then
    return jsonb_build_object('outcome', 'unrecognized');
  end if;

  select q.distance into v_next_distance
    from (
      select t.client_id,
             sqrt(sum(power(t.descriptor[i]::double precision - p_descriptor[i]::double precision, 2))) as distance
        from public.client_face_templates t
        cross join generate_series(1, 128) as i
       where t.client_id <> v_client
       group by t.client_id
       order by distance
       limit 1
    ) q;
  if v_next_distance is not null and v_next_distance - v_distance < 0.06 then
    return jsonb_build_object('outcome', 'ambiguous');
  end if;

  select c.full_name, c.status into v_name, v_status
    from public.gym_clients c where c.id = v_client for update;
  if v_status <> 'active' then
    return jsonb_build_object('outcome', 'not_authorized', 'reason', 'inactive', 'client_id', v_client, 'client_name', v_name);
  end if;

  v_access := public.plan_access_state(v_client, 'gym', public.plan_local_today());
  if coalesce(v_access->>'state', 'none') <> 'active' then
    return jsonb_build_object('outcome', 'not_authorized', 'reason', 'no_active_gym_validity', 'client_id', v_client, 'client_name', v_name);
  end if;

  insert into public.client_visits(client_id, source, recorded_by)
  values (v_client, 'face', auth.uid())
  on conflict (client_id, local_day) do nothing
  returning id into v_visit;
  if v_visit is null then
    v_already := true;
    select v.id into v_visit from public.client_visits v
     where v.client_id = v_client and v.local_day = public.plan_local_today();
  end if;

  return jsonb_build_object(
    'outcome', 'authorized',
    'client_id', v_client,
    'client_name', v_name,
    'already', v_already,
    'visit_id', v_visit
  );
end;
$$;

revoke all on function public.face_attendance_feature_status() from public, anon;
revoke all on function public.client_face_consent_status() from public, anon;
revoke all on function public.client_face_accept_consent(text) from public, anon;
revoke all on function public.client_face_enroll(real[]) from public, anon;
revoke all on function public.client_face_revoke_consent() from public, anon;
revoke all on function public.client_face_check_in(real[]) from public, anon;
grant execute on function public.face_attendance_feature_status() to authenticated;
grant execute on function public.client_face_consent_status() to authenticated;
grant execute on function public.client_face_accept_consent(text) to authenticated;
grant execute on function public.client_face_enroll(real[]) to authenticated;
grant execute on function public.client_face_revoke_consent() to authenticated;
grant execute on function public.client_face_check_in(real[]) to authenticated;

commit;
notify pgrst, 'reload schema';
