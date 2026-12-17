-- ============================================================
--  00122_alertas_operativas.sql
-- ============================================================
--  Sistema de alertas operativas para Caja (actividad online):
--  - Separa por completo los 3 mundos:
--      1) Desarrollador: bot Telegram propio (sin cambios).
--      2) Dueño: bot + grupo privado Telegram con temas (solo
--         servidor; nunca se guarda ni expone en esta tabla).
--      3) Caja: avisos persistentes en `public.operational_alerts`
--         hasta que el personal marque «Revisado» (registra quién
--         atendió, cuándo y tiempo de respuesta en segundos).
--  - Si una alerta queda sin revisar, el endpoint de cron avisa
--    al dueño cada 10 minutos usando `last_escalated_at` y
--    `escalation_count` (columnas ocultas para el rol Cajero en
--    la API `/api/panel/alerts`).
--  - NO agrega ningún trigger en tablas existentes (preserva
--    `finance_writes_ready()` y la suite de pagos/concurrencia).
--  - Aislamiento de turnos para Cajero: un cajero ve alertas
--    pendientes (`reviewed_at is null`) y solo las revisadas por
--    su propia cuenta; administración/superadmin ve todo.
--    Entrenadores, socios y anónimos no tienen acceso.
--  - 100% idempotente. Compatible con Supabase y PGlite.
-- ============================================================

create table if not exists public.operational_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'order_new',
    'order_payment_reported',
    'lead_trial',
    'contact_message',
    'arm_chat',
    'booking_new'
  )),
  -- Bloqueado a 'caja' para que alertas de control del dueño nunca
  -- puedan filtrarse en esta tabla ni mostrarse a recepción.
  audience text not null default 'caja' check (audience in ('caja')),
  title text not null check (length(btrim(title)) between 2 and 160),
  summary text not null default '' check (length(summary) <= 400),
  actor_label text null check (actor_label is null or length(actor_label) <= 120),
  contact_hint text null check (contact_hint is null or length(contact_hint) <= 120),
  amount_nio numeric(12, 2) null check (amount_nio is null or amount_nio >= 0),
  reference_key text null check (reference_key is null or length(reference_key) <= 160),
  target_path text not null check (target_path like '/panel/%' and length(target_path) <= 160),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz null,
  reviewed_by uuid null references public.profiles(id) on delete set null,
  reviewed_by_name text null check (reviewed_by_name is null or length(reviewed_by_name) <= 120),
  response_seconds integer null check (response_seconds is null or response_seconds >= 0),
  last_escalated_at timestamptz null,
  escalation_count integer not null default 0 check (escalation_count >= 0)
);

-- Pendientes ordenadas por antigüedad (bandeja de Caja y cron de escalación).
create index if not exists operational_alerts_pending_idx
  on public.operational_alerts (created_at asc)
  where reviewed_at is null;

-- Evita duplicar alertas pendientes para el mismo evento (por ejemplo,
-- varios mensajes seguidos en ARM o reintentos). Al marcarse «Revisado»,
-- una nueva interacción del mismo hilo puede volver a abrir alerta.
create unique index if not exists operational_alerts_dedupe_pending_idx
  on public.operational_alerts (kind, reference_key)
  where reference_key is not null and reviewed_at is null;

-- Historial reciente de alertas atendidas (auditoría para administración).
create index if not exists operational_alerts_reviewed_idx
  on public.operational_alerts (reviewed_at desc)
  where reviewed_at is not null;

-- RLS estricto: lectura solo por caja/admin/superadmin con 2FA (aal2).
-- Escritura directa prohibida a `anon` y `authenticated`: solo
-- `service_role` inserta/escala y `operational_alert_review` marca revisado.
alter table public.operational_alerts enable row level security;
alter table public.operational_alerts force row level security;

revoke all on table public.operational_alerts from public, anon, authenticated;
grant select on table public.operational_alerts to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on table public.operational_alerts to service_role';
  end if;
end $$;

drop policy if exists operational_alerts_staff_read on public.operational_alerts;
create policy operational_alerts_staff_read
  on public.operational_alerts
  for select
  to authenticated
  using (
    public.crm_is_staff()
    and audience = 'caja'
    and (
      reviewed_at is null
      or reviewed_by = auth.uid()
      or public.is_admin()
    )
  );

-- Marca una alerta operativa como «Revisado» de forma atómica e idempotente.
-- Registra quién la atendió y cuántos segundos tardó desde su creación.
create or replace function public.operational_alert_review(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.operational_alerts;
  v_name text;
  v_seconds integer;
  v_now timestamptz := now();
  v_is_admin boolean;
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;

  if p_id is null then
    raise exception 'NOT_FOUND';
  end if;

  v_is_admin := public.is_admin();

  select * into v_row
    from public.operational_alerts
   where id = p_id
     and audience = 'caja'
   for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_row.reviewed_at is not null then
    return jsonb_build_object(
      'id', v_row.id,
      'already', true,
      'reviewed_at', v_row.reviewed_at,
      'reviewed_by', case when v_is_admin or v_row.reviewed_by = auth.uid() then v_row.reviewed_by else null end,
      'reviewed_by_name', case when v_is_admin or v_row.reviewed_by = auth.uid() then v_row.reviewed_by_name else null end,
      'response_seconds', v_row.response_seconds
    );
  end if;

  select coalesce(nullif(btrim(full_name), ''), nullif(btrim(email), ''), 'Personal')
    into v_name
    from public.profiles
   where id = auth.uid();

  v_name := left(coalesce(v_name, 'Personal'), 120);
  v_seconds := greatest(0, floor(extract(epoch from (v_now - v_row.created_at)))::integer);

  update public.operational_alerts
     set reviewed_at = v_now,
         reviewed_by = auth.uid(),
         reviewed_by_name = v_name,
         response_seconds = v_seconds
   where id = v_row.id;

  return jsonb_build_object(
    'id', v_row.id,
    'already', false,
    'reviewed_at', v_now,
    'reviewed_by', auth.uid(),
    'reviewed_by_name', v_name,
    'response_seconds', v_seconds
  );
end;
$$;

revoke all on function public.operational_alert_review(uuid) from public, anon, authenticated;
grant execute on function public.operational_alert_review(uuid) to authenticated;

-- Publicación Realtime (solo si existe en la instancia; PGlite la omite).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'operational_alerts'
     ) then
    execute 'alter publication supabase_realtime add table public.operational_alerts';
  end if;
end $$;

notify pgrst, 'reload schema';
