-- 00106_caja_aprobacion_y_cuentas_principales.sql
--
-- Punto 4: cerrar caja -> pendiente de aprobación del admin -> al aprobar,
-- la plata se suma automaticamente a la cuenta principal (Caja fuerte C$
-- / Caja fuerte US$). Las cuentas Caja fuerte son visibles y administradas
-- SOLO por administrador y superadministrador.
--
-- Flujo:
--   1. Al cerrar caja (finance_cash_close), la caja queda cerrada pero con
--      approval_status = 'pending': la plata NO se mueve a la cuenta aún.
--   2. El admin/superadmin aprueba (finance_cash_approve): la plata del
--      cierre se suma a la cuenta Caja fuerte correspondiente (NIO -> acc_cash_nio,
--      USD -> acc_cash_usd) y se registra un movimiento de ingreso.
--   3. Las cuentas Caja fuerte quedan restringidas: nadie menos admin/superadmin
--      puede verlas (politica restrictiva en bank_accounts).

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.cash_sessions') is null
     or to_regclass('public.bank_accounts') is null
     or to_regclass('public.transactions') is null
     or to_regprocedure('public.is_admin()') is null
     or to_regprocedure('public.finance_cash_close(uuid, uuid, numeric, numeric, text)') is null then
    raise exception 'CASH_APPROVAL_PREREQUISITE_MISSING';
  end if;
end $$;

-- 1) Columnas de aprobación en cash_sessions (todas opcionales; las cajas
--    viejas sin aprobación quedan como históricas).
alter table public.cash_sessions
  add column if not exists approval_status text,
  add column if not exists approved_by uuid references public.profiles (id) on delete set null,
  add column if not exists approved_at timestamptz;

alter table public.cash_sessions
  add constraint cash_approval_status_chk
    check (approval_status is null or approval_status in ('pending', 'approved', 'rejected'));

-- 2) Al cerrar caja, queda 'pending' (la plata NO se mueve hasta la aprobación).
create or replace function public.finance_cash_close(
  p_request uuid,
  p_session uuid,
  p_counted_nio numeric,
  p_counted_usd numeric,
  p_notes text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_session public.cash_sessions;
  v_existing uuid;
  v_movements jsonb;
  v_expected_nio numeric;
  v_expected_usd numeric;
  v_difference_nio numeric;
  v_difference_usd numeric;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_request is null or p_session is null then raise exception 'INVALID_REQUEST'; end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;
  if p_counted_nio is null or p_counted_usd is null
     or p_counted_nio < 0 or p_counted_usd < 0
     or p_counted_nio > 99999999 or p_counted_usd > 99999999
     or p_counted_nio <> round(p_counted_nio, 2)
     or p_counted_usd <> round(p_counted_usd, 2) then
    raise exception 'INVALID_AMOUNT';
  end if;

  select id into v_existing
  from public.cash_sessions
  where close_request_id = p_request;
  if found then return public.finance_cash_row_json(v_existing); end if;

  select * into v_session from public.cash_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_session.closed_at is not null then raise exception 'CASH_ALREADY_CLOSED'; end if;
  if v_session.opened_by <> auth.uid() and not public.is_admin() then
    raise exception 'CASH_NOT_YOURS';
  end if;

  v_movements := public.finance_cash_movements(v_session.opened_at, now());
  v_expected_nio := v_session.opening_balance_nio
    + coalesce((v_movements ->> 'incomeNio')::numeric, 0)
    - coalesce((v_movements ->> 'expenseNio')::numeric, 0)
    + coalesce((v_movements ->> 'transferInNio')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutNio')::numeric, 0);
  v_expected_usd := v_session.opening_balance_usd
    + coalesce((v_movements ->> 'incomeUsd')::numeric, 0)
    - coalesce((v_movements ->> 'expenseUsd')::numeric, 0)
    + coalesce((v_movements ->> 'transferInUsd')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutUsd')::numeric, 0);

  if abs(v_expected_nio) > 999999999.99 or abs(v_expected_usd) > 999999999.99 then
    raise exception 'INVALID_AMOUNT';
  end if;

  v_difference_nio := round(p_counted_nio - v_expected_nio, 2);
  v_difference_usd := round(p_counted_usd - v_expected_usd, 2);

  if v_notes is null and (v_difference_nio <> 0 or v_difference_usd <> 0) then
    raise exception 'CASH_DIFFERENCE_REASON_REQUIRED';
  end if;

  update public.cash_sessions set
    closed_by = auth.uid(),
    closed_at = now(),
    closing_balance_nio = p_counted_nio,
    closing_balance_usd = p_counted_usd,
    expected_balance_nio = v_expected_nio,
    expected_balance_usd = v_expected_usd,
    difference_nio = v_difference_nio,
    difference_usd = v_difference_usd,
    close_notes = v_notes,
    close_request_id = p_request,
    -- La caja se cierra en estado 'pending': la plata se mueve a la cuenta
    -- principal solo cuando el admin aprueba (finance_cash_approve).
    approval_status = 'pending'
  where id = v_session.id;

  return public.finance_cash_row_json(v_session.id);
end $$;

revoke all on function public.finance_cash_close(uuid, uuid, numeric, numeric, text)
  from public, anon;
grant execute on function public.finance_cash_close(uuid, uuid, numeric, numeric, text)
  to authenticated;

-- 3) Aprobación del admin: mueve la plata del cierre a la cuenta Caja fuerte.
create or replace function public.finance_cash_approve(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_session public.cash_sessions;
  v_nio numeric;
  v_usd numeric;
  v_request uuid := gen_random_uuid();
  v_acc_nio public.bank_accounts;
  v_acc_usd public.bank_accounts;
  v_tx_nio uuid;
  v_tx_usd uuid;
  v_at timestamptz := clock_timestamp();
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if p_session is null then raise exception 'INVALID_REQUEST'; end if;

  select * into v_session from public.cash_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_session.closed_at is null then raise exception 'CASH_NOT_CLOSED'; end if;
  if coalesce(v_session.approval_status, '') = 'approved' then
    -- Idempotente: si ya se aprobó, devolver el estado actual.
    return jsonb_build_object('sessionId', v_session.id, 'approvalStatus', 'approved');
  end if;
  if coalesce(v_session.approval_status, '') <> 'pending' then
    raise exception 'CASH_NOT_PENDING';
  end if;

  v_nio := coalesce(v_session.closing_balance_nio, 0);
  v_usd := coalesce(v_session.closing_balance_usd, 0);

  -- Cuenta Caja fuerte NIO.
  if v_nio > 0 then
    select * into v_acc_nio from public.bank_accounts
      where id = 'acc_cash_nio' and is_active and currency = 'NIO' for update;
    if not found then raise exception 'SIN_CUENTA_NIO'; end if;
    insert into public.transactions(
      type, status, occurred_at, account_id, method_id, category_id,
      member_id, client_id, crm_request_id, amount, currency,
      amount_nio, amount_usd, fx_used, concept, created_by, created_at, updated_at
    ) values (
      'income', 'completed', v_at, 'acc_cash_nio', 'pm_cash_nio', null,
      null, null, v_request, v_nio, 'NIO',
      v_nio, 0, 1.0, 'Caja cerrada - aprobación admin', auth.uid(), v_at, v_at
    ) returning id into v_tx_nio;
    update public.bank_accounts
       set balance = balance + v_nio
     where id = 'acc_cash_nio';
  end if;

  -- Cuenta Caja fuerte USD.
  if v_usd > 0 then
    select * into v_acc_usd from public.bank_accounts
      where id = 'acc_cash_usd' and is_active and currency = 'USD' for update;
    if not found then raise exception 'SIN_CUENTA_USD'; end if;
    insert into public.transactions(
      type, status, occurred_at, account_id, method_id, category_id,
      member_id, client_id, crm_request_id, amount, currency,
      amount_nio, amount_usd, fx_used, concept, created_by, created_at, updated_at
    ) values (
      'income', 'completed', v_at, 'acc_cash_usd', 'pm_cash_usd', null,
      null, null, v_request, v_usd, 'USD',
      0, v_usd, 1.0, 'Caja cerrada - aprobación admin', auth.uid(), v_at, v_at
    ) returning id into v_tx_usd;
    update public.bank_accounts
       set balance = balance + v_usd
     where id = 'acc_cash_usd';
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
    'summedUsd', v_usd
  );
end $$;

revoke all on function public.finance_cash_approve(uuid) from public, anon, authenticated;
grant execute on function public.finance_cash_approve(uuid) to authenticated;

-- 4) Lista de cajas pendientes de aprobación (para el panel del admin).
create or replace function public.finance_cash_pending_approvals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'closedAt', s.closed_at,
      'closedByName', (select full_name from public.profiles p where p.id = s.closed_by),
      'closingNio', s.closing_balance_nio,
      'closingUsd', s.closing_balance_usd,
      'differenceNio', s.difference_nio,
      'differenceUsd', s.difference_usd,
      'approvalStatus', s.approval_status
    ) order by s.closed_at desc
  ), '[]'::jsonb) into v
  from public.cash_sessions s
  where s.closed_at is not null
    and s.approval_status = 'pending'
  order by s.closed_at desc
  limit 50;
  return v;
end $$;

revoke all on function public.finance_cash_pending_approvals() from public, anon;
grant execute on function public.finance_cash_pending_approvals() to authenticated;

-- 5) El estado de la caja incluye el estado de aprobación.
create or replace function public.finance_cash_row_json(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.cash_sessions;
  v_movements jsonb;
  v_expected_nio numeric;
  v_expected_usd numeric;
begin
  select * into v_session from public.cash_sessions where id = p_id;
  if not found then return null; end if;

  v_movements := public.finance_cash_movements(
    v_session.opened_at,
    coalesce(v_session.closed_at, now())
  );
  v_expected_nio := v_session.opening_balance_nio
    + coalesce((v_movements ->> 'incomeNio')::numeric, 0)
    - coalesce((v_movements ->> 'expenseNio')::numeric, 0)
    + coalesce((v_movements ->> 'transferInNio')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutNio')::numeric, 0);
  v_expected_usd := v_session.opening_balance_usd
    + coalesce((v_movements ->> 'incomeUsd')::numeric, 0)
    - coalesce((v_movements ->> 'expenseUsd')::numeric, 0)
    + coalesce((v_movements ->> 'transferInUsd')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutUsd')::numeric, 0);

  return jsonb_build_object(
    'id', v_session.id,
    'open', v_session.closed_at is null,
    'openedAt', v_session.opened_at,
    'openedById', v_session.opened_by,
    'openedByName', (select full_name from public.profiles where id = v_session.opened_by),
    'openingNio', v_session.opening_balance_nio,
    'openingUsd', v_session.opening_balance_usd,
    'closedAt', v_session.closed_at,
    'closedByName', (select full_name from public.profiles where id = v_session.closed_by),
    'closingNio', v_session.closing_balance_nio,
    'closingUsd', v_session.closing_balance_usd,
    'expectedNio', v_expected_nio,
    'expectedUsd', v_expected_usd,
    'differenceNio', v_session.difference_nio,
    'differenceUsd', v_session.difference_usd,
    'closeNotes', v_session.close_notes,
    'approvalStatus', v_session.approval_status,
    'approvedByName', (select full_name from public.profiles where id = v_session.approved_by),
    'approvedAt', v_session.approved_at
  );
end $$;

-- 6) Las cuentas Caja fuerte son visibles SOLO para admin/superadmin
--    (politica restrictiva: nadie menos admin/superadmin puede verlas).
--    is_admin() ya incluye a superadmin.
drop policy if exists caja_fuerte_admin_only_restrictive on public.bank_accounts;
create policy caja_fuerte_admin_only_restrictive on public.bank_accounts
  as restrictive
  for select
  to authenticated
  using (
    public.is_admin()
    or account_type <> 'caja_fuerte'
  );

-- 7) `finance_accounts_state` es security definer: la politica restrictiva de
--    arriba NO se aplica dentro de la funcion. Un cajero (no admin) podria
--    leer cuentas Caja fuerte si llama la RPC directamente. Se reescribe la
--    funcion para filtrar las cuentas Caja fuerte cuando el usuario no es
--    administrador, matching la politica restrictiva.
create or replace function public.finance_accounts_state(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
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
  -- Cuentas Caja fuerte: solo admin/superadmin las ve (matching la politica
  -- restrictiva `caja_fuerte_admin_only_restrictive`).
  where v_can_manage or a.account_type <> 'caja_fuerte';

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
  from public.payment_methods m;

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

  -- La bitácora sólo la ve quien puede cambiar la configuración.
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
      'currencies', jsonb_build_array('NIO', 'USD'),
      'transferRule', 'Una transferencia mueve plata entre dos cuentas: no es ingreso ni gasto. Se guarda la tasa NIO/USD usada.'
    )
  );
end $$;

commit;
