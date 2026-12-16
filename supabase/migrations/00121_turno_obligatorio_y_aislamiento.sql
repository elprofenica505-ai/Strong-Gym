-- ============================================================
--  00121_turno_obligatorio_y_aislamiento.sql
-- ============================================================
--  Reglas de turno para el rol Cajero (matutino / vespertino):
--  1) Agrega `cash_session_id` (nullable) a `public.transactions`
--     para vincular cada movimiento del cajero a su turno exacto.
--     Sin triggers (preserva `finance_writes_ready()`).
--  2) Bloquea cobros/ventas/gastos de un cajero sin su propio
--     turno abierto (`CASH_SHIFT_REQUIRED` si la caja está
--     cerrada; `CASH_SHIFT_OTHER_USER` si otra cajera la dejó
--     abierta). Todos los flujos de cobro pasan por
--     `finance_record_movement` (servicios, planes, carrito con
--     productos, venta de productos, abonos y órdenes online).
--     Administración y superadmin no se ven bloqueados.
--  3) Aísla lecturas del cajero a su turno abierto actual:
--     `finance_movements_page`, `finance_read` (`summary` y
--     `transactions`), `finance_recent_receipts`,
--     `finance_receipt`, `finance_cash_state` (oculta montos si
--     el turno abierto es de otra persona y limita el historial
--     a los turnos propios) y `finance_void_plan`.
--  4) Restaura `movements`, `countedNio`, `countedUsd`,
--     `closedById`, `notes` y el `expectedNio` congelado en
--     `finance_cash_row_json` (omitidos accidentalmente en 00106)
--     conservando `closingNio`, `closingUsd` y aprobación.
--  5) Agrega políticas RLS `RESTRICTIVE` de `SELECT` en
--     `transactions`, `finance_entries` y `finance_voids` para
--     que un cajero no pueda leer otros turnos por consulta
--     directa.
--
--  100% idempotente. No modifica roles ni datos históricos.
-- ============================================================

-- 1) Vínculo de cada transacción con su turno de caja.
do $$
begin
  if to_regclass('public.transactions') is not null
     and to_regclass('public.cash_sessions') is not null then
    alter table public.transactions
      add column if not exists cash_session_id uuid
      references public.cash_sessions(id) on delete set null;
    create index if not exists idx_transactions_cash_session_id
      on public.transactions (cash_session_id, occurred_at desc)
      where cash_session_id is not null;
  end if;
end $$;

-- 2) ID del turno abierto del cajero autenticado (NULL para otros roles o si no tiene turno).
create or replace function public.cashier_open_session_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when public.is_cashier() then (
      select s.id
      from public.cash_sessions s
      where s.opened_by = auth.uid()
        and s.closed_at is null
      order by s.opened_at desc, s.id
      limit 1
    )
    else null
  end;
$$;

revoke all on function public.cashier_open_session_id() from public, anon;
grant execute on function public.cashier_open_session_id() to authenticated;

-- 3) JSON completo de una sesión de caja (combina campos de 00087/00096 y 00106).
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
  v_calc_nio numeric;
  v_calc_usd numeric;
  v_expected_nio numeric;
  v_expected_usd numeric;
begin
  select * into v_session from public.cash_sessions where id = p_id;
  if not found then return null; end if;

  v_movements := public.finance_cash_movements(
    v_session.opened_at,
    coalesce(v_session.closed_at, now())
  );
  v_calc_nio := v_session.opening_balance_nio
    + coalesce((v_movements ->> 'incomeNio')::numeric, 0)
    - coalesce((v_movements ->> 'expenseNio')::numeric, 0)
    + coalesce((v_movements ->> 'transferInNio')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutNio')::numeric, 0);
  v_calc_usd := v_session.opening_balance_usd
    + coalesce((v_movements ->> 'incomeUsd')::numeric, 0)
    - coalesce((v_movements ->> 'expenseUsd')::numeric, 0)
    + coalesce((v_movements ->> 'transferInUsd')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutUsd')::numeric, 0);

  if v_session.closed_at is not null then
    v_expected_nio := coalesce(v_session.expected_balance_nio, v_calc_nio);
    v_expected_usd := coalesce(v_session.expected_balance_usd, v_calc_usd);
  else
    v_expected_nio := v_calc_nio;
    v_expected_usd := v_calc_usd;
  end if;

  return jsonb_build_object(
    'id', v_session.id,
    'open', v_session.closed_at is null,
    'openedAt', v_session.opened_at,
    'openedById', v_session.opened_by,
    'openedByName', (select full_name from public.profiles where id = v_session.opened_by),
    'openingNio', v_session.opening_balance_nio,
    'openingUsd', v_session.opening_balance_usd,
    'closedAt', v_session.closed_at,
    'closedById', v_session.closed_by,
    'closedByName', (select full_name from public.profiles where id = v_session.closed_by),
    'countedNio', v_session.closing_balance_nio,
    'countedUsd', v_session.closing_balance_usd,
    'closingNio', v_session.closing_balance_nio,
    'closingUsd', v_session.closing_balance_usd,
    'expectedNio', v_expected_nio,
    'expectedUsd', v_expected_usd,
    'differenceNio', v_session.difference_nio,
    'differenceUsd', v_session.difference_usd,
    'notes', v_session.notes,
    'closeNotes', v_session.close_notes,
    'approvalStatus', v_session.approval_status,
    'approvedByName', (select full_name from public.profiles where id = v_session.approved_by),
    'approvedAt', v_session.approved_at,
    'movements', v_movements
  );
end;
$$;

revoke all on function public.finance_cash_row_json(uuid) from public, anon, authenticated;

-- 4) Estado de caja: para cajero oculta montos si el turno abierto es ajeno
--    y muestra sólo sus propios turnos cerrados en el historial.
create or replace function public.finance_cash_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_open public.cash_sessions;
  v_has_open boolean := false;
  v_is_cashier boolean := public.is_cashier();
  v_open_json jsonb := null;
  v_history jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;

  select * into v_open
  from public.cash_sessions
  where closed_at is null
  order by opened_at desc, id
  limit 1;
  v_has_open := found;

  if v_has_open then
    if v_is_cashier and v_open.opened_by <> auth.uid() then
      v_open_json := jsonb_build_object(
        'id', v_open.id,
        'open', true,
        'openedAt', v_open.opened_at,
        'openedById', v_open.opened_by,
        'openedByName', (select full_name from public.profiles where id = v_open.opened_by),
        'openingNio', 0,
        'openingUsd', 0,
        'closedAt', null,
        'closedById', null,
        'closedByName', null,
        'countedNio', null,
        'countedUsd', null,
        'closingNio', null,
        'closingUsd', null,
        'expectedNio', 0,
        'expectedUsd', 0,
        'differenceNio', null,
        'differenceUsd', null,
        'notes', null,
        'closeNotes', null,
        'approvalStatus', null,
        'movements', jsonb_build_object(
          'incomeNio', 0, 'incomeUsd', 0,
          'expenseNio', 0, 'expenseUsd', 0,
          'transferInNio', 0, 'transferInUsd', 0,
          'transferOutNio', 0, 'transferOutUsd', 0,
          'count', 0, 'accounts', '[]'::jsonb
        )
      );
    else
      v_open_json := public.finance_cash_row_json(v_open.id);
    end if;
  end if;

  select coalesce(
    jsonb_agg(public.finance_cash_row_json(recent.id) order by recent.closed_at desc),
    '[]'::jsonb
  ) into v_history
  from (
    select id, closed_at
    from public.cash_sessions
    where closed_at is not null
      and (not v_is_cashier or opened_by = auth.uid())
    order by closed_at desc
    limit case when v_is_cashier then 10 else 20 end
  ) recent;

  return jsonb_build_object(
    'open', v_open_json,
    'history', v_history,
    'cashRule', 'Cuenta de caja (caja_fuerte): apertura + ingresos − egresos ± transferencias con otras cuentas.'
  );
end;
$$;

revoke all on function public.finance_cash_state() from public, anon;
grant execute on function public.finance_cash_state() to authenticated;

-- 5) Escritura única de movimientos: exige turno propio abierto para cajero
--    y estampa `cash_session_id` en la transacción recién creada.
create or replace function public.finance_record_movement(
  p_request uuid,
  p_kind text,
  p_client uuid,
  p_amount numeric,
  p_currency text,
  p_method text,
  p_account text,
  p_concept text,
  p_fx numeric,
  p_category text default null,
  p_cash_received numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_change numeric;
  v_id uuid;
  v_existing numeric;
  v_found boolean := false;
  v_already_recorded boolean := false;
  v_open_id uuid := null;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_request is null then raise exception 'INVALID_REQUEST'; end if;
  if p_kind = 'expense' and not public.finance_permission_enabled('cashier_can_manage_expenses') then
    raise exception 'AUTH';
  end if;
  if p_cash_received is not null and p_kind is distinct from 'service_income' then
    raise exception 'INVALID_CASH_RECEIVED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request::text, 0));
  if exists(select 1 from public.client_debt_entries where request_id = p_request) then
    raise exception 'REQUEST_CONFLICT';
  end if;

  select exists(select 1 from public.finance_entries where request_id = p_request)
    into v_already_recorded;

  if public.is_cashier() and not v_already_recorded then
    v_open_id := public.cashier_open_session_id();
    if v_open_id is null then
      if exists(select 1 from public.cash_sessions where closed_at is null) then
        raise exception 'CASH_SHIFT_OTHER_USER';
      end if;
      raise exception 'CASH_SHIFT_REQUIRED';
    end if;
  end if;

  if p_cash_received is not null then
    select (receipt ->> 'cashReceived')::numeric into v_existing
      from public.finance_entries where request_id = p_request;
    v_found := found;
    if v_found and coalesce(v_existing, -1) <> p_cash_received then
      raise exception 'REQUEST_CONFLICT';
    end if;
  end if;

  v_change := public.finance_cash_change(p_amount, p_currency, p_account, p_cash_received);
  v_id := public.finance_record_movement_before_debts(
    p_request, p_kind, p_client, p_amount, p_currency, p_method, p_account, p_concept, p_fx, p_category
  );

  if v_open_id is not null then
    update public.transactions
       set cash_session_id = v_open_id
     where id = v_id
       and cash_session_id is null;
  end if;

  if p_cash_received is not null then
    perform public.finance_cash_stamp(v_id, p_cash_received, v_change);
  end if;
  return v_id;
end;
$$;

revoke all on function public.finance_record_movement(uuid, text, uuid, numeric, text, text, text, text, numeric, text, numeric) from public, anon;
grant execute on function public.finance_record_movement(uuid, text, uuid, numeric, text, text, text, text, numeric, text, numeric) to authenticated;

-- 6) Anulaciones: el cajero sólo puede anular movimientos de su propio turno
--    abierto, y la reversa hereda el mismo `cash_session_id`.
do $$
begin
  if to_regprocedure('public.finance_void_plan(uuid)') is not null then
    execute $fn$
      create or replace function public.finance_void_plan(p_transaction uuid)
      returns jsonb
      language plpgsql
      stable
      security definer
      set search_path = public, pg_temp
      as $body$
      declare
        v_t public.transactions;
        v_void public.finance_voids;
        v_is_reversal boolean;
        v_admin boolean;
        v_cashier boolean;
        v_today boolean;
        v_own boolean;
        v_closed_cash boolean;
        v_open_id uuid;
        v_code text;
      begin
        if not public.crm_is_staff() then raise exception 'AUTH'; end if;
        select * into v_t from public.transactions where id = p_transaction;
        if not found then raise exception 'NOT_FOUND'; end if;

        select * into v_void from public.finance_voids where original_id = p_transaction;
        v_is_reversal := exists (
          select 1 from public.finance_voids where reversal_id = p_transaction
        );
        v_admin := public.is_admin();
        v_cashier := public.is_cashier();
        v_open_id := case when v_cashier then public.cashier_open_session_id() else null end;
        v_own := v_t.created_by is not null and v_t.created_by = auth.uid();
        v_today := (v_t.occurred_at at time zone 'America/Managua')::date
          = public.plan_local_today();
        v_closed_cash := exists (
          select 1
          from public.cash_sessions s
          join public.bank_accounts a on a.id = v_t.account_id
          where s.closed_at is not null
            and (
              v_t.cash_session_id = s.id
              or (
                v_t.cash_session_id is null
                and a.account_type = 'caja_fuerte'
                and v_t.occurred_at >= s.opened_at
                and v_t.occurred_at <= s.closed_at
              )
            )
        );

        v_code := case
          when v_t.type::text = 'transfer' then 'NOT_VOIDABLE'
          when v_void.id is not null then 'ALREADY_VOIDED'
          when v_is_reversal then 'IS_REVERSAL'
          when v_closed_cash then 'CASH_SESSION_CLOSED'
          when v_admin then 'ALLOWED'
          when not v_cashier then 'NOT_ALLOWED'
          when not public.finance_permission_enabled('cashier_can_void') then 'PERMISSION_OFF'
          when v_open_id is null then 'CASH_SHIFT_REQUIRED'
          when not v_own then 'NOT_YOURS'
          when v_t.cash_session_id is distinct from v_open_id then 'CASH_SESSION_CLOSED'
          when not v_today then 'NOT_TODAY'
          else 'ALLOWED'
        end;

        return jsonb_build_object(
          'transactionId', v_t.id,
          'concept', v_t.concept,
          'type', v_t.type::text,
          'amount', v_t.amount,
          'currency', v_t.currency,
          'occurredAt', v_t.occurred_at,
          'accountId', v_t.account_id,
          'isReversal', v_is_reversal,
          'alreadyVoided', v_void.id is not null,
          'voidedAt', v_void.created_at,
          'closedCashSession', v_closed_cash,
          'allowed', v_code = 'ALLOWED',
          'code', v_code
        );
      end;
      $body$;
    $fn$;
  end if;

  if to_regprocedure('public.finance_void_movement(uuid, uuid, text)') is not null then
    execute $fn$
      create or replace function public.finance_void_movement(
        p_request uuid,
        p_transaction uuid,
        p_reason text
      )
      returns jsonb
      language plpgsql
      security definer
      set search_path = public, pg_temp
      set lock_timeout = '5s'
      as $body$
      declare
        v_t public.transactions;
        v_account public.bank_accounts;
        v_plan jsonb;
        v_existing public.finance_voids;
        v_payload jsonb;
        v_reason text := trim(coalesce(p_reason, ''));
        v_reversal uuid;
        v_actor_name text;
        v_actor_role text;
        v_after numeric;
        v_delta numeric;
        v_at timestamptz := clock_timestamp();
        v_receipt jsonb;
        v_void_id uuid;
        v_stock jsonb;
      begin
        if not public.crm_is_staff() then raise exception 'AUTH'; end if;
        if p_request is null then raise exception 'INVALID_REQUEST'; end if;
        if p_transaction is null then raise exception 'NOT_FOUND'; end if;
        if char_length(v_reason) not between 5 and 300 then raise exception 'INVALID_REASON'; end if;
        v_payload := jsonb_build_object('transaction', p_transaction, 'reason', v_reason);
        perform pg_advisory_xact_lock(hashtextextended(p_request::text, 0));
        select * into v_existing from public.finance_voids where request_id = p_request;
        if found then
          if v_existing.payload is distinct from v_payload then raise exception 'REQUEST_CONFLICT'; end if;
          return v_existing.receipt;
        end if;
        if not public.finance_writes_ready() then raise exception 'FINANCE_REVIEW_REQUIRED'; end if;
        select * into v_t from public.transactions where id = p_transaction for update;
        if not found then raise exception 'NOT_FOUND'; end if;
        v_plan := public.finance_void_plan(p_transaction);
        if not coalesce((v_plan ->> 'allowed')::boolean, false) then
          raise exception '%', coalesce(v_plan ->> 'code', 'NOT_ALLOWED');
        end if;
        select full_name into v_actor_name from public.profiles where id = auth.uid() for share;
        if not found then raise exception 'AUTH'; end if;
        select role::text into v_actor_role from public.profiles where id = auth.uid();
        select * into v_account from public.bank_accounts where id = v_t.account_id for update;
        if not found then raise exception 'INVALID_ACCOUNT'; end if;
        if v_account.currency <> v_t.currency then raise exception 'INVALID_ACCOUNT'; end if;
        v_delta := case when v_t.type::text = 'expense' then v_t.amount else -v_t.amount end;
        v_after := v_account.balance + v_delta;
        if abs(v_after) > 9999999999.99 then raise exception 'INVALID_PAYMENT'; end if;
        insert into public.transactions(
          type, status, occurred_at, account_id, method_id, category_id, member_id,
          client_id, crm_request_id, amount, currency, amount_nio, amount_usd,
          fx_used, concept, created_by, created_at, updated_at, cash_session_id
        ) values (
          case when v_t.type::text = 'expense' then 'income'::public.transaction_type else 'expense'::public.transaction_type end,
          'completed', v_at, v_t.account_id, v_t.method_id, v_t.category_id,
          v_t.member_id, v_t.client_id, p_request, v_t.amount, v_t.currency,
          v_t.amount_nio, v_t.amount_usd, v_t.fx_used,
          left('Anulación: ' || v_t.concept, 200), auth.uid(), v_at, v_at, v_t.cash_session_id
        ) returning id into v_reversal;
        update public.bank_accounts set balance = v_after where id = v_t.account_id;
        v_stock := public.finance_void_stock_restore(v_t.id, v_reversal);
        v_receipt := jsonb_build_object(
          'id', v_reversal, 'reference', 'SG-' || v_reversal::text, 'requestId', p_request,
          'kind', 'void', 'originalId', v_t.id, 'reversalId', v_reversal, 'reason', v_reason,
          'occurredAt', v_at, 'amount', v_t.amount, 'currency', v_t.currency,
          'amountNio', v_t.amount_nio, 'amountUsd', v_t.amount_usd,
          'originalConcept', v_t.concept, 'concept', left('Anulación: ' || v_t.concept, 200),
          'clientId', v_t.client_id, 'accountId', v_t.account_id, 'accountName', v_account.name,
          'accountBefore', v_account.balance, 'accountAfter', v_after, 'stockRestored', v_stock,
          'actorId', auth.uid(), 'actorName', v_actor_name
        );
        insert into public.finance_voids(
          request_id, original_id, reversal_id, reason, actor_id, actor_name, actor_role, payload, receipt
        ) values (
          p_request, v_t.id, v_reversal, v_reason, auth.uid(), v_actor_name, v_actor_role, v_payload, v_receipt
        ) returning id into v_void_id;
        if v_t.client_id is not null then
          insert into public.client_events(client_id, action, details, actor_id)
          values (
            v_t.client_id, 'payment_void',
            jsonb_build_object('transaction_id', v_t.id, 'reversal_id', v_reversal, 'void_id', v_void_id,
              'amount', v_t.amount, 'currency', v_t.currency, 'reason', v_reason),
            auth.uid()
          );
        end if;
        return v_receipt;
      end;
      $body$;
    $fn$;
  end if;
end $$;

-- 7) Historial paginado: el cajero sólo ve los movimientos de su turno abierto.
create or replace function public.finance_movements_page(
  p_search text default '',
  p_direction text default '',
  p_status text default '',
  p_currency text default '',
  p_method text default 'all',
  p_hide_expenses boolean default false,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_search text := btrim(coalesce(p_search, ''));
  v_pattern text;
  v_direction text := nullif(btrim(coalesce(p_direction, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_currency text := nullif(btrim(coalesce(p_currency, '')), '');
  v_method text := nullif(btrim(coalesce(p_method, '')), '');
  v_is_cashier boolean := public.is_cashier();
  v_open_id uuid := null;
  v_hide_expenses boolean := coalesce(p_hide_expenses, false)
    or not public.finance_permission_enabled('cashier_can_manage_expenses');
  v_total integer;
  v_rows jsonb;
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;
  if char_length(v_search) > 80 then
    raise exception 'INVALID_SEARCH';
  end if;
  if v_direction is not null
     and v_direction not in (
       select unnest(enum_range(null::public.transaction_type))::text
     ) then
    raise exception 'INVALID_DIRECTION';
  end if;
  if v_status is not null
     and v_status <> 'reversed'
     and v_status not in (
       select unnest(enum_range(null::public.transaction_status))::text
     ) then
    raise exception 'INVALID_STATUS';
  end if;
  if v_currency is not null and v_currency not in ('NIO', 'USD') then
    raise exception 'INVALID_CURRENCY';
  end if;

  if v_is_cashier then
    v_open_id := public.cashier_open_session_id();
    if v_open_id is null then
      return jsonb_build_object(
        'total', 0,
        'limit', v_limit,
        'offset', v_offset,
        'rows', '[]'::jsonb
      );
    end if;
  end if;

  v_pattern := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with filtered as (
    select
      t.id, t.occurred_at, t.type, t.status, t.amount, t.currency,
      t.fx_used, t.amount_nio, t.method_id, t.account_id, t.member_id,
      t.category_id, t.concept, t.notes, t.created_by,
      c.full_name as client_name,
      p.full_name as member_name,
      v.reason as voided_reason
    from public.transactions t
    left join public.gym_clients c on c.id = t.client_id
    left join public.profiles p on p.id = t.member_id
    left join public.finance_voids v on v.original_id = t.id
    where (not v_is_cashier or t.cash_session_id = v_open_id)
      and (not v_hide_expenses or t.type <> 'expense')
      and (v_direction is null or t.type::text = v_direction)
      and (v_status is null or t.status::text = v_status)
      and (v_currency is null or t.currency::text = v_currency)
      and (
        v_method is null
        or v_method = 'all'
        or (v_method = 'none' and t.method_id is null)
        or t.method_id = v_method
      )
      and (
        v_search = ''
        or t.concept ilike v_pattern
        or coalesce(t.notes, '') ilike v_pattern
        or coalesce(c.full_name, '') ilike v_pattern
        or coalesce(p.full_name, '') ilike v_pattern
      )
  ), page as (
    select * from filtered
    order by occurred_at desc, id desc
    limit v_limit offset v_offset
  )
  select
    (select count(*) from filtered)::integer,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', page.id,
            'occurred_at', page.occurred_at,
            'direction', page.type,
            'status', page.status,
            'amount', page.amount,
            'currency', page.currency,
            'fx_rate', page.fx_used,
            'base_amount', page.amount_nio,
            'payment_method_id', page.method_id,
            'account_id', page.account_id,
            'member_id', page.member_id,
            'member', case
              when page.member_name is null then null
              else jsonb_build_object('full_name', page.member_name)
            end,
            'expense_category_id', page.category_id,
            'concept', page.concept,
            'notes', page.notes,
            'created_by', page.created_by,
            'client', case
              when page.client_name is null then null
              else jsonb_build_object('full_name', page.client_name)
            end,
            'voided_reason', page.voided_reason
          )
          order by page.occurred_at desc, page.id desc
        )
        from page
      ),
      '[]'::jsonb
    )
  into v_total, v_rows;

  return jsonb_build_object(
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'rows', v_rows
  );
end;
$$;

revoke all on function public.finance_movements_page(text, text, text, text, text, boolean, integer, integer) from public, anon;
grant execute on function public.finance_movements_page(text, text, text, text, text, boolean, integer, integer) to authenticated;

-- 8) Lectura consolidada: para cajero, `summary` y `transactions` se acotan al
--    turno abierto propio y `openRegister` incluye `openedById` / `openedByName`.
create or replace function public.finance_read(p_section text, p_limit integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
  v_monthly boolean := public.finance_permission_enabled('cashier_can_view_monthly_result');
  v_charts boolean := public.finance_permission_enabled('cashier_can_view_charts');
  v_account_balances boolean := public.finance_permission_enabled('cashier_can_view_account_balances');
  v_expenses boolean := public.finance_permission_enabled('cashier_can_manage_expenses');
  v_receivables boolean := public.finance_permission_enabled('cashier_can_view_receivables');
  v_is_cashier boolean := public.is_cashier();
  v_open_id uuid := case when v_is_cashier then public.cashier_open_session_id() else null end;
  v_open_row public.cash_sessions;
  v_has_open boolean := false;
  v_open_reg jsonb := 'null'::jsonb;
  v_shift_inc numeric := 0;
  v_shift_exp numeric := 0;
  v_shift_cnt bigint := 0;
  v_limit integer := greatest(1, least(coalesce(p_limit, 30), 366));
  v_shift_tx jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if public.crm_finance_layout() <> 'bank_accounts_split' then raise exception 'FINANCE_SCHEMA_UNSUPPORTED'; end if;

  if p_section = 'monthly' and not v_monthly then raise exception 'AUTH'; end if;
  if p_section in ('daily', 'method_totals') and not v_charts then raise exception 'AUTH'; end if;
  if p_section = 'receivables' and not v_receivables then raise exception 'AUTH'; end if;
  if p_section = 'categories' and not v_expenses then raise exception 'AUTH'; end if;

  v := public.finance_read_before_debts(p_section, p_limit);

  if p_section = 'summary' then
    v := jsonb_set(v, '{data,totalOwed}', to_jsonb(coalesce((v #>> '{data,totalOwed}')::numeric, 0) + (select coalesce(sum(debt_nio), 0) from public.client_debt_balances)));
    v := jsonb_set(v, '{data,totalOwedUsd}', to_jsonb(coalesce((v #>> '{data,totalOwedUsd}')::numeric, 0) + (select coalesce(sum(debt_usd), 0) from public.client_debt_balances)));

    select * into v_open_row
    from public.cash_sessions
    where closed_at is null
    order by opened_at desc, id
    limit 1;
    v_has_open := found;

    if v_has_open then
      v_open_reg := jsonb_build_object(
        'id', v_open_row.id,
        'openedAt', v_open_row.opened_at,
        'openedById', v_open_row.opened_by,
        'openedByName', (select full_name from public.profiles where id = v_open_row.opened_by),
        'openingAmount', case when v_is_cashier and v_open_row.opened_by <> auth.uid() then 0 else v_open_row.opening_balance_nio end,
        'openingAmountUsd', case when v_is_cashier and v_open_row.opened_by <> auth.uid() then 0 else v_open_row.opening_balance_usd end
      );
    end if;
    v := jsonb_set(v, '{data,openRegister}', v_open_reg, true);

    if v_is_cashier then
      if v_open_id is not null then
        select
          coalesce(sum(case when t.type::text = 'income' then t.amount_nio else 0 end), 0),
          coalesce(sum(case when t.type::text = 'expense' then t.amount_nio else 0 end), 0),
          count(*) filter (where v_expenses or t.type::text <> 'expense')
        into v_shift_inc, v_shift_exp, v_shift_cnt
        from public.transactions t
        where t.status::text = 'completed'
          and t.cash_session_id = v_open_id;
      end if;
      if not v_expenses then
        v_shift_exp := 0;
      end if;
      v := jsonb_set(v, '{data,incomeToday}', to_jsonb(v_shift_inc));
      v := jsonb_set(v, '{data,expenseToday}', to_jsonb(v_shift_exp));
      v := jsonb_set(v, '{data,netToday}', to_jsonb(v_shift_inc - v_shift_exp));
      v := jsonb_set(v, '{data,txToday}', to_jsonb(v_shift_cnt));
    end if;
  elsif p_section = 'receivables' then
    select jsonb_set(v, '{data}', coalesce(jsonb_agg(r order by (r ->> 'total_owed_nio')::numeric desc, r ->> 'member_id', r ->> 'client_id'), '[]'::jsonb)) into v from (
      select value as r from jsonb_array_elements(v -> 'data')
      union all
      select jsonb_build_object(
        'member_id', null, 'client_id', c.id, 'full_name', c.full_name, 'email', c.email, 'phone', c.phone,
        'invoices_open', null, 'total_owed_nio', b.debt_nio, 'total_owed_usd', b.debt_usd,
        'oldest_due', null, 'days_overdue', null
      )
      from public.client_debt_balances b
      join public.gym_clients c on c.id = b.client_id
      where b.debt_nio > 0 or b.debt_usd > 0
    ) r;
  end if;

  if p_section = 'summary' then
    if not v_monthly then
      v := jsonb_set(v, '{data,incomeMonth}', '0'::jsonb);
      v := jsonb_set(v, '{data,expenseMonth}', '0'::jsonb);
      v := jsonb_set(v, '{data,netMonth}', '0'::jsonb);
      v := jsonb_set(v, '{data,txMonth}', '0'::jsonb);
    end if;
    if not v_receivables then
      v := jsonb_set(v, '{data,totalOwed}', '0'::jsonb);
      v := jsonb_set(v, '{data,totalOwedUsd}', '0'::jsonb);
    end if;
  elsif p_section = 'accounts' and not v_account_balances then
    select jsonb_set(v, '{data}', coalesce(jsonb_agg(jsonb_set(r, '{balance}', '0'::jsonb) order by ord), '[]'::jsonb)) into v
    from jsonb_array_elements(v -> 'data') with ordinality as rows(r, ord);
  elsif p_section = 'transactions' then
    if v_is_cashier then
      if v_open_id is null then
        v := jsonb_set(v, '{data}', '[]'::jsonb);
      else
        select coalesce(jsonb_agg(to_jsonb(r) order by r.occurred_at desc, r.id), '[]'::jsonb)
        into v_shift_tx
        from (
          select
            t.id, t.occurred_at, t.type::text as direction, t.status::text as status,
            t.amount, t.currency, t.fx_used as fx_rate, t.amount_nio as base_amount,
            t.method_id as payment_method_id, t.account_id, t.member_id,
            null::uuid as invoice_id, t.category_id as expense_category_id,
            t.concept, t.notes, t.created_by,
            case when p.id is not null then jsonb_build_object('full_name', p.full_name) end as member,
            case when c.id is not null then jsonb_build_object('full_name', c.full_name) end as client
          from public.transactions t
          left join public.profiles p on p.id = t.member_id
          left join public.gym_clients c on c.id = t.client_id
          where t.cash_session_id = v_open_id
            and (v_expenses or t.type::text <> 'expense')
          order by t.occurred_at desc, t.id
          limit v_limit
        ) r;
        v := jsonb_set(v, '{data}', v_shift_tx);
      end if;
    elsif not v_expenses then
      select jsonb_set(v, '{data}', coalesce(jsonb_agg(r order by ord), '[]'::jsonb)) into v
      from jsonb_array_elements(v -> 'data') with ordinality as rows(r, ord)
      where coalesce(r ->> 'direction', '') <> 'expense';
    end if;
  elsif p_section = 'daily' and not v_expenses then
    select jsonb_set(v, '{data}', coalesce(jsonb_agg(
      jsonb_set(jsonb_set(r, '{expense_nio}', '0'::jsonb), '{net_nio}', coalesce(r -> 'income_nio', '0'::jsonb)) order by ord
    ), '[]'::jsonb)) into v
    from jsonb_array_elements(v -> 'data') with ordinality as rows(r, ord);
  elsif p_section = 'method_totals' and not v_expenses then
    select jsonb_set(v, '{data}', coalesce(jsonb_agg(
      jsonb_set(jsonb_set(r, '{expense_nio}', '0'::jsonb), '{total_nio}', coalesce(r -> 'income_nio', '0'::jsonb)) order by ord
    ), '[]'::jsonb)) into v
    from jsonb_array_elements(v -> 'data') with ordinality as rows(r, ord);
  end if;

  return v;
end;
$$;

revoke all on function public.finance_read(text, integer) from public, anon;
grant execute on function public.finance_read(text, integer) to authenticated;

-- 9) Comprobantes: el cajero sólo ve comprobantes de su turno abierto.
create or replace function public.finance_recent_receipts(p_kind text, p_client uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_cashier boolean := public.is_cashier();
  v_open_id uuid := case when v_is_cashier then public.cashier_open_session_id() else null end;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_kind is null or p_kind not in ('service_income', 'expense')
     or (p_kind = 'service_income' and p_client is null)
     or (p_kind = 'expense' and p_client is not null) then
    raise exception 'INVALID_PAYMENT';
  end if;
  if p_kind = 'expense'
     and not public.finance_permission_enabled('cashier_can_manage_expenses') then
    raise exception 'AUTH';
  end if;
  if v_is_cashier and v_open_id is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(receipt order by created_at desc, transaction_id)
    from (
      select e.receipt, e.created_at, e.transaction_id
      from public.finance_entries e
      left join public.transactions t on t.id = e.transaction_id
      where e.payload ->> 'kind' = p_kind
        and (p_client is null or e.payload ->> 'client' = p_client::text)
        and (not v_is_cashier or t.cash_session_id = v_open_id)
      order by e.created_at desc, e.transaction_id
      limit 50
    ) r
  ), '[]'::jsonb);
end;
$$;

create or replace function public.finance_receipt(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payload jsonb;
  v_receipt jsonb;
  v_session_id uuid;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select e.payload, e.receipt, t.cash_session_id
    into v_payload, v_receipt, v_session_id
  from public.finance_entries e
  left join public.transactions t on t.id = e.transaction_id
  where e.transaction_id = p_id;
  if not found then raise exception 'RECEIPT_NOT_FOUND'; end if;
  if coalesce(v_payload ->> 'kind', v_receipt ->> 'kind', '') = 'expense'
     and not public.finance_permission_enabled('cashier_can_manage_expenses') then
    raise exception 'AUTH';
  end if;
  if public.is_cashier() then
    if v_session_id is null or v_session_id is distinct from public.cashier_open_session_id() then
      raise exception 'AUTH';
    end if;
  end if;
  return v_receipt;
end;
$$;

-- 10) RLS RESTRICTIVE para evitar que un cajero lea otros turnos por consulta directa.
do $$
begin
  if to_regclass('public.transactions') is not null then
    drop policy if exists "transactions_cashier_open_shift_restrictive" on public.transactions;
    create policy "transactions_cashier_open_shift_restrictive"
      on public.transactions as restrictive
      for select to authenticated
      using (
        not public.is_cashier()
        or (
          cash_session_id is not null
          and cash_session_id = public.cashier_open_session_id()
        )
      );
  end if;

  if to_regclass('public.finance_entries') is not null then
    drop policy if exists "finance_entries_cashier_open_shift_restrictive" on public.finance_entries;
    create policy "finance_entries_cashier_open_shift_restrictive"
      on public.finance_entries as restrictive
      for select to authenticated
      using (
        not public.is_cashier()
        or exists (
          select 1
          from public.transactions t
          where t.id = transaction_id
            and t.cash_session_id is not null
            and t.cash_session_id = public.cashier_open_session_id()
        )
      );
  end if;

  if to_regclass('public.finance_voids') is not null then
    drop policy if exists "finance_voids_cashier_open_shift_restrictive" on public.finance_voids;
    create policy "finance_voids_cashier_open_shift_restrictive"
      on public.finance_voids as restrictive
      for select to authenticated
      using (
        not public.is_cashier()
        or exists (
          select 1
          from public.transactions t
          where t.id = original_id
            and t.cash_session_id is not null
            and t.cash_session_id = public.cashier_open_session_id()
        )
      );
  end if;
end $$;
