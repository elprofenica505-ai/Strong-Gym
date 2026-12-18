-- 00125: Entrenadores sin exigencia de MFA (aal2).
-- Decisión del usuario (2026-12-17, opción 4-A):
--   - Administración (admin / superadmin) y Caja mantienen MFA obligatorio (aal2)
--     en is_admin(), is_superadmin(), is_cashier(), is_staff() y crm_is_staff().
--   - Entrenador (trainer) entra solo con correo y contraseña (aal1), porque su
--     acceso está restringido a nombres, nombre del plan, medidas, metas y
--     rutinas (sin finanzas, cobros, deudas, teléfonos, correos ni notas médicas).
--   - Idempotente. No modifica tablas, disparadores ni escritores financieros.

begin;
set local lock_timeout = '5s';

create or replace function public.is_trainer()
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
          and role::text = 'trainer'
     );
$$;

revoke all on function public.is_trainer() from public, anon;
grant execute on function public.is_trainer() to authenticated;

commit;
