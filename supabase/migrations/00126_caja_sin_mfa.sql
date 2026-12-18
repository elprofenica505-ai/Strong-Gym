-- 00126: Caja (cashier) sin exigencia de MFA (aal2).
-- Decisión del usuario (2026-12-18):
--   - Administración (admin / superadmin) mantiene MFA obligatorio (aal2)
--     en is_admin(), is_superadmin(), is_staff() y crm_is_staff().
--   - Caja (cashier) entra solo con correo y contraseña (aal1), igual que
--     entrenadores (00125) y clientes. Mantiene sus restricciones de rol,
--     turno obligatorio aislado (00121) e interruptores de permisos.
--   - Idempotente. No modifica tablas, disparadores ni escritores financieros.

begin;
set local lock_timeout = '5s';

create or replace function public.is_cashier()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
     and exists (
       select 1
         from public.profiles
        where id = auth.uid()
          and role::text = 'cashier'
     );
$$;

revoke all on function public.is_cashier() from public, anon;
grant execute on function public.is_cashier() to authenticated;

create or replace function public.cashier_daily_close_enabled()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
     and exists (
       select 1
         from public.profiles
        where id = auth.uid()
          and role::text = 'cashier'
     )
     and coalesce(
       (select enabled from public.staff_permissions where key = 'cashier_can_view_daily_close'),
       false
     );
$$;

revoke all on function public.cashier_daily_close_enabled() from public, anon;
grant execute on function public.cashier_daily_close_enabled() to authenticated;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
     and exists (
       select 1
         from public.profiles
        where id = auth.uid()
          and (
            role::text = 'cashier'
            or (
              role::text in ('admin', 'superadmin')
              and coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
            )
          )
     );
$$;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

create or replace function public.crm_is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
     and exists (
       select 1
         from public.profiles
        where id = auth.uid()
          and (
            role::text = 'cashier'
            or (
              role::text in ('admin', 'superadmin')
              and coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
            )
          )
     );
$$;

revoke all on function public.crm_is_staff() from public, anon;
grant execute on function public.crm_is_staff() to authenticated;

commit;
