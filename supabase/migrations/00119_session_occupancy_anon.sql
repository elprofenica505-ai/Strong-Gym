-- ============================================================
--  00119_session_occupancy_anon.sql
-- ============================================================
--  Actualiza la vista `public.session_occupancy` para evaluar
--  `admin`/`superadmin` con `aal2` directamente con `auth.jwt()`,
--  `auth.uid()` y `public.profiles` (en lugar de invocar
--  `public.is_admin()`, cuyo `EXECUTE` está revocado para `anon`
--  y produciría `42501` al leer horarios públicos).
--
--  100% idempotente.
-- ============================================================

create or replace view public.session_occupancy as
  select
    b.session_id,
    count(*) filter (
      where b.status = any (array['confirmed'::public.booking_status, 'attended'::public.booking_status])
    )::integer as booked_count
  from public.bookings b
  join public.sessions s on s.id = b.session_id
  join public.classes c on c.id = s.class_id
  where c.is_active = true
     or (
       coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
       and exists (
         select 1 from public.profiles p
         where p.id = auth.uid()
           and p.role::text in ('admin', 'superadmin')
       )
     )
  group by b.session_id;

grant select on public.session_occupancy to anon, authenticated;
