-- 00110 — Reportes internos para administradores
-- Cada administrador con MFA puede crear reportes y consultar el registro.
-- La tabla no permite cambios de estado desde el cliente en esta primera versión.

begin;
set local lock_timeout = '5s';

create table if not exists public.internal_reports (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  category text not null check (category in ('sistema', 'cobros', 'reservas', 'clientes', 'inventario', 'otro')),
  title text not null check (char_length(title) between 4 and 140),
  description text not null check (char_length(description) between 10 and 3000),
  priority text not null default 'normal' check (priority in ('baja', 'normal', 'alta', 'urgente')),
  created_at timestamptz not null default now()
);

create index if not exists internal_reports_created_at_idx
  on public.internal_reports (created_at desc);

alter table public.internal_reports enable row level security;
revoke all on public.internal_reports from anon, authenticated;
grant select, insert on public.internal_reports to authenticated;

drop policy if exists internal_reports_admin_read on public.internal_reports;
create policy internal_reports_admin_read on public.internal_reports
  for select to authenticated using (public.is_admin());

drop policy if exists internal_reports_admin_insert on public.internal_reports;
create policy internal_reports_admin_insert on public.internal_reports
  for insert to authenticated
  with check (public.is_admin() and created_by = (select auth.uid()));

commit;
notify pgrst, 'reload schema';
