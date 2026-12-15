-- ============================================================
--  00116_caja_nio_y_visibilidad_inactivos.sql
-- ============================================================
--  1) Corrige `finance_cash_approve(uuid)`:
--       · Deposita en la cuenta principal `caja_fuerte_nio` (NIO)
--         usando el método `efectivo_nio` (en vez de los IDs
--         inexistentes `acc_cash_nio` / `pm_cash_nio`).
--       · Rechaza cualquier cierre con monto USD > 0
--         (`MONEDA_NO_PERMITIDA`), conforme a operación sólo C$.
--  2) Oculta cuentas inactivas / USD y métodos de pago inactivos
--     de la app (en `finance_accounts_state` y en RLS de
--     `bank_accounts` y `payment_methods`), conservando los
--     registros en la base por si se reactivan en el futuro.
--  3) Endurece RLS de `classes`, `plans` y `sessions` para que
--     cualquier disciplina o plan inactivo quede oculto para todo
--     el público y personal no administrador (sólo `admin` y
--     `superadmin` vía `public.is_admin()` pueden verlos y
--     reactivarlos; al reactivarlos reaparecen automáticamente).
--  4) Actualiza `arm_datos_publicos()` para emitir únicamente
--     planes activos en `NIO` (ocultando planes ligados a clases
--     inactivas y eliminando el fallback a `USD`).
--  5) Revoca EXECUTE de `public`/`anon` en `set_client_routine`.
--
--  100% idempotente. No contiene datos específicos de un gimnasio.
-- ============================================================

begin;
set local lock_timeout = '10s';

-- ------------------------------------------------------------
-- 1) Corregir finance_cash_approve (sólo NIO -> caja_fuerte_nio)
-- ------------------------------------------------------------
create or replace function public.finance_cash_approve(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $function$
declare
  v_session public.cash_sessions;
  v_nio numeric;
  v_usd numeric;
  v_request uuid := gen_random_uuid();
  v_acc_nio public.bank_accounts;
  v_method_nio text;
  v_tx_nio uuid;
  v_at timestamptz := clock_timestamp();
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if p_session is null then raise exception 'INVALID_REQUEST'; end if;

  select * into v_session from public.cash_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_session.closed_at is null then raise exception 'CASH_NOT_CLOSED'; end if;
  if coalesce(v_session.approval_status, '') = 'approved' then
    return jsonb_build_object('sessionId', v_session.id, 'approvalStatus', 'approved');
  end if;
  if coalesce(v_session.approval_status, '') <> 'pending' then
    raise exception 'CASH_NOT_PENDING';
  end if;

  v_nio := coalesce(v_session.closing_balance_nio, 0);
  v_usd := coalesce(v_session.closing_balance_usd, 0);

  if v_usd > 0 then
    raise exception 'MONEDA_NO_PERMITIDA';
  end if;

  if v_nio > 0 then
    select * into v_acc_nio
      from public.bank_accounts
     where id = 'caja_fuerte_nio'
       and is_active
       and currency = 'NIO'
     for update;
    if not found then raise exception 'SIN_CUENTA_NIO'; end if;

    select id into v_method_nio
      from public.payment_methods
     where id = 'efectivo_nio'
       and is_active
       and currency = 'NIO'
     limit 1;
    if not found then raise exception 'SIN_METODO_NIO'; end if;

    insert into public.transactions(
      type, status, occurred_at, account_id, method_id, category_id,
      member_id, client_id, crm_request_id, amount, currency,
      amount_nio, amount_usd, fx_used, concept, created_by, created_at, updated_at
    ) values (
      'income', 'completed', v_at, 'caja_fuerte_nio', v_method_nio, null,
      null, null, v_request, v_nio, 'NIO',
      v_nio, 0, 1.0, 'Caja cerrada - aprobación admin', auth.uid(), v_at, v_at
    ) returning id into v_tx_nio;

    update public.bank_accounts
       set balance = balance + v_nio
     where id = 'caja_fuerte_nio';
  end if;

  update public.cash_sessions
     set approval_status = 'approved',
         approved_by = auth.uid(),
         approved_at = now()
   where id = v_session.id;

  return jsonb_build_object(
    'sessionId', v_session.id,
    'approvalStatus', 'approved',
    'approvedAt', now(),
    'summedNio', v_nio,
    'summedUsd', 0
  );
end $function$;

revoke all on function public.finance_cash_approve(uuid) from public, anon, authenticated;
grant execute on function public.finance_cash_approve(uuid) to authenticated;

-- ------------------------------------------------------------
-- 2) Ocultar cuentas/métodos inactivos y USD en finance_accounts_state
-- ------------------------------------------------------------
create or replace function public.finance_accounts_state(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_can_manage boolean := public.is_admin();
  v_balances boolean := public.is_admin()
    or public.finance_permission_enabled('cashier_can_view_account_balances');
  v_accounts jsonb;
  v_methods jsonb;
  v_categories jsonb;
  v_transfers jsonb;
  v_audit jsonb;
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'accountType', a.account_type,
      'currency', a.currency,
      'bankName', a.bank_name,
      'accountNumber', a.account_number,
      'isActive', a.is_active,
      'displayOrder', a.display_order,
      'balance', case when v_balances then a.balance else null end,
      'movements', (
        select count(*)
        from public.transactions t
        where t.account_id = a.id or t.destination_account_id = a.id
      ),
      'cashOpen', case
        when a.account_type = 'caja_fuerte'
          then exists(select 1 from public.cash_sessions c where c.closed_at is null)
        else false
      end
    ) order by a.display_order, a.name, a.id), '[]'::jsonb)
  into v_accounts
  from public.bank_accounts a
  where a.currency = 'NIO'
    and a.is_active = true
    and (v_can_manage or a.account_type <> 'caja_fuerte');

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'name', m.name,
      'currency', m.currency,
      'feePct', m.fee_pct,
      'isActive', m.is_active,
      'displayOrder', m.display_order,
      'movements', (select count(*) from public.transactions t where t.method_id = m.id)
    ) order by m.display_order, m.name, m.id), '[]'::jsonb)
  into v_methods
  from public.payment_methods m
  where m.currency = 'NIO'
    and m.is_active = true;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'color', c.color,
      'budgetMonthly', c.budget_monthly,
      'isActive', c.is_active,
      'displayOrder', c.display_order,
      'movements', (select count(*) from public.transactions t where t.category_id = c.id)
    ) order by c.display_order, c.name, c.id), '[]'::jsonb)
  into v_categories
  from public.expense_categories c;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'occurredAt', t.occurred_at,
      'status', t.status,
      'fromId', t.account_id,
      'fromName', f.name,
      'toId', t.destination_account_id,
      'toName', d.name,
      'amountOut', t.amount,
      'currencyOut', t.currency,
      'amountIn', case
        when coalesce(d.currency, t.currency) = 'NIO' then round(t.amount_nio, 2)
        else round(t.amount_usd, 2)
      end,
      'currencyIn', coalesce(d.currency, t.currency),
      'fx', t.fx_used,
      'amountNio', t.amount_nio,
      'concept', t.concept,
      'createdByName', (select p.full_name from public.profiles p where p.id = t.created_by),
      'voided', exists(select 1 from public.finance_voids v where v.original_id = t.id),
      'voidReason', (select v.reason from public.finance_voids v where v.original_id = t.id)
    ) order by t.occurred_at desc, t.id desc), '[]'::jsonb)
  into v_transfers
  from (
    select *
    from public.transactions
    where type = 'transfer'
    order by occurred_at desc, id desc
    limit v_limit
  ) t
  join public.bank_accounts f on f.id = t.account_id
  left join public.bank_accounts d on d.id = t.destination_account_id;

  if v_can_manage then
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id,
        'at', x.at,
        'action', x.action,
        'target', x.target,
        'actorName', (select p.full_name from public.profiles p where p.id = x.actor_id),
        'details', x.details
      ) order by x.at desc), '[]'::jsonb)
    into v_audit
    from (
      select * from public.finance_settings_audit order by at desc limit 20
    ) x;
  end if;

  return jsonb_build_object(
    'accounts', v_accounts,
    'methods', v_methods,
    'categories', v_categories,
    'transfers', v_transfers,
    'audit', coalesce(v_audit, '[]'::jsonb),
    'canManage', v_can_manage,
    'balancesVisible', v_balances,
    'rules', jsonb_build_object(
      'accountTypes', jsonb_build_array('caja_fuerte'),
      'currencies', jsonb_build_array('NIO'),
      'transferRule', 'Una transferencia mueve plata entre dos cuentas: no es ingreso ni gasto.'
    )
  );
end $function$;

-- ------------------------------------------------------------
-- 3) RLS: ocultar clases/planes/sesiones inactivos a no-admins,
--    y ocultar cuentas/métodos inactivos o USD de lecturas directas
-- ------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.crm_is_staff()') is not null then
    if to_regclass('public.bank_accounts') is not null then
      drop policy if exists "bank_accounts_staff_select_v1" on public.bank_accounts;
      create policy "bank_accounts_staff_select_v1"
        on public.bank_accounts as permissive
        for select to authenticated
        using (public.crm_is_staff() and is_active = true and currency = 'NIO');
    end if;

    if to_regclass('public.payment_methods') is not null then
      drop policy if exists "payment_methods_staff_select_v1" on public.payment_methods;
      create policy "payment_methods_staff_select_v1"
        on public.payment_methods as permissive
        for select to authenticated
        using (public.crm_is_staff() and is_active = true);
    end if;
  end if;

  if to_regprocedure('public.is_admin()') is not null then
    if to_regclass('public.classes') is not null then
      drop policy if exists "classes_read_public_v1" on public.classes;
      create policy "classes_read_public_v1"
        on public.classes as permissive
        for select to anon, authenticated
        using (is_active = true or public.is_admin());
    end if;

    if to_regclass('public.plans') is not null then
      drop policy if exists "planes: lectura pública" on public.plans;
      create policy "planes: lectura pública"
        on public.plans as permissive
        for select to anon, authenticated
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

    if to_regclass('public.sessions') is not null then
      drop policy if exists "horarios: lectura pública" on public.sessions;
      create policy "horarios: lectura pública"
        on public.sessions as permissive
        for select to anon, authenticated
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

-- ------------------------------------------------------------
-- 4) Asistente ARM: sólo planes activos (y de clase activa) en NIO
-- ------------------------------------------------------------
create or replace function public.arm_datos_publicos()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select jsonb_build_object(
    'planes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug',       p.slug,
        'name',       coalesce(p.name_es, p.name_en),
        'price',      p.price_nio,
        'currency',   'NIO',
        'period',     p.period,
        'is_popular', p.is_popular
      ))
      from (
        select pl.slug, pl.name_es, pl.name_en, pl.price_nio, pl.period, pl.is_popular
        from public.plans pl
        where pl.is_active = true
          and pl.price_nio is not null
          and pl.price_nio > 0
          and (
            pl.class_id is null
            or exists (
              select 1 from public.classes c
              where c.id = pl.class_id and c.is_active = true
            )
          )
        order by pl.sort_order
        limit 6
      ) p
    ), '[]'::jsonb),
    'productos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name',      pr.name,
        'price',     pr.price,
        'currency',  'NIO',
        'category',  pr.category
      ))
      from (
        select name, price, category
        from public.products
        where status = 'activo'
        order by category, name
        limit 50
      ) pr
    ), '[]'::jsonb)
  );
$function$;

revoke all on function public.arm_datos_publicos() from public;
grant execute on function public.arm_datos_publicos() to anon, authenticated;

-- ------------------------------------------------------------
-- 5) Asegurar permisos en set_client_routine (tras 00100)
-- ------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.set_client_routine(uuid, text, text[], jsonb)') is not null then
    revoke all on function public.set_client_routine(uuid, text, text[], jsonb) from public, anon;
    grant execute on function public.set_client_routine(uuid, text, text[], jsonb) to authenticated;
  end if;
end $$;

commit;
