-- ============================================================
--  00117_rls_restrictivo_cuentas_y_ocupacion.sql
-- ============================================================
--  Complementa `00116`:
--  1) Agrega políticas `RESTRICTIVE` de `SELECT` en `bank_accounts`
--     (`is_active = true and currency = 'NIO'`) y `payment_methods`
--     (`is_active = true`) para que políticas permisivas previas
--     (`Staff can write ...`, `security_bank_accounts_staff_read`)
--     no expongan cuentas inactivas/USD ni métodos inactivos.
--  2) Actualiza la vista `public.session_occupancy` para omitir
--     sesiones de clases inactivas a usuarios no administradores
--     (preservando el conteo de reservas para `anon`/`authenticated`
--     sobre clases activas y la vista completa para `is_admin()`).
--
--  100% idempotente.
-- ============================================================

begin;
set local lock_timeout = '10s';

do $$
begin
  if to_regclass('public.bank_accounts') is not null then
    drop policy if exists "bank_accounts_active_nio_restrictive" on public.bank_accounts;
    create policy "bank_accounts_active_nio_restrictive"
      on public.bank_accounts as restrictive
      for select to authenticated
      using (is_active = true and currency = 'NIO');
  end if;

  if to_regclass('public.payment_methods') is not null then
    drop policy if exists "payment_methods_active_restrictive" on public.payment_methods;
    create policy "payment_methods_active_restrictive"
      on public.payment_methods as restrictive
      for select to authenticated
      using (is_active = true);
  end if;
end $$;

create or replace view public.session_occupancy as
  select
    b.session_id,
    count(*) filter (
      where b.status = any (array['confirmed'::public.booking_status, 'attended'::public.booking_status])
    )::integer as booked_count
  from public.bookings b
  join public.sessions s on s.id = b.session_id
  join public.classes c on c.id = s.class_id
  where public.is_admin() or c.is_active = true
  group by b.session_id;

grant select on public.session_occupancy to anon, authenticated;

commit;
