-- ============================================================
--  00118_rls_anon_sin_is_admin.sql
-- ============================================================
--  Separa las políticas de lectura de `classes`, `plans` y
--  `sessions` entre `anon` y `authenticated`:
--    · `anon` no tiene `EXECUTE` sobre `public.is_admin()` (y no
--      se le otorga), así que su política consulta únicamente
--      filas activas sin invocar `is_admin()`.
--    · `authenticated` evalúa `public.is_admin()` para que sólo
--      `admin` y `superadmin` vean registros inactivos.
--
--  100% idempotente.
-- ============================================================

begin;
set local lock_timeout = '10s';

do $$
begin
  if to_regclass('public.classes') is not null then
    drop policy if exists "classes_read_public_v1" on public.classes;
    drop policy if exists "classes_read_anon_v1" on public.classes;
    create policy "classes_read_anon_v1"
      on public.classes as permissive
      for select to anon
      using (is_active = true);

    if to_regprocedure('public.is_admin()') is not null then
      drop policy if exists "classes_read_auth_v1" on public.classes;
      create policy "classes_read_auth_v1"
        on public.classes as permissive
        for select to authenticated
        using (is_active = true or public.is_admin());
    end if;
  end if;

  if to_regclass('public.plans') is not null then
    drop policy if exists "planes: lectura pública" on public.plans;
    drop policy if exists "planes: lectura anónima" on public.plans;
    create policy "planes: lectura anónima"
      on public.plans as permissive
      for select to anon
      using (
        is_active = true
        and (
          class_id is null
          or exists (
            select 1 from public.classes c
            where c.id = plans.class_id and c.is_active = true
          )
        )
      );

    if to_regprocedure('public.is_admin()') is not null then
      drop policy if exists "planes: lectura autenticada" on public.plans;
      create policy "planes: lectura autenticada"
        on public.plans as permissive
        for select to authenticated
        using (
          public.is_admin()
          or (
            is_active = true
            and (
              class_id is null
              or exists (
                select 1 from public.classes c
                where c.id = plans.class_id and c.is_active = true
              )
            )
          )
        );
    end if;
  end if;

  if to_regclass('public.sessions') is not null then
    drop policy if exists "horarios: lectura pública" on public.sessions;
    drop policy if exists "horarios: lectura anónima" on public.sessions;
    create policy "horarios: lectura anónima"
      on public.sessions as permissive
      for select to anon
      using (
        exists (
          select 1 from public.classes c
          where c.id = sessions.class_id and c.is_active = true
        )
      );

    if to_regprocedure('public.is_admin()') is not null then
      drop policy if exists "horarios: lectura autenticada" on public.sessions;
      create policy "horarios: lectura autenticada"
        on public.sessions as permissive
        for select to authenticated
        using (
          public.is_admin()
          or exists (
            select 1 from public.classes c
            where c.id = sessions.class_id and c.is_active = true
          )
        );
    end if;
  end if;
end $$;

commit;
