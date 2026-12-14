-- 00107 — Solo Córdobas en todo el sistema + alertas de ventas por Realtime.
--
-- Contexto legal: Ley Monetaria (Dec. 304/1988 art. 3), Ley 1232 (2024)
-- art. 106 y Ley 842 (Protección de Consumidores) art. 10 inciso 5 prohíben
-- exponer precios y cobrar/pagar en divisas extranjeras dentro del país.
-- El BCN dispuso que desde 2025 todos los precios y pagos se expresan y
-- liquidan en Córdoba (C$). Por eso el gimnasio opera SOLO en Córdobas.
--
-- Qué hace esta migración (aditiva, nada se borra):
--  1) Métodos de pago: apaga (is_active=false) todo método con moneda USD
--     o BOTH. Solo quedan activos los métodos en NIO. El historial de
--     transacciones que usaron métodos USD queda intacto (no se borra).
--  2) `tienda_metodos_pago` (público) devuelve solo métodos NIO activos.
--  3) Cuentas (`bank_accounts`): apaga las cuentas en USD. Solo se
--     muestran cuentas NIO.
--  4) `finance_accounts_state` (panel) excluye cuentas y métodos USD, y
--     devolvemos `currencies: ['NIO']` para que la UI no ofrezca dólares.
--  5) `embudo_crear_orden`: por defecto usa un método NIO activo; el
--     `source` de la orden/lead se acepta ('whatsapp'/'web').
--  6) Realtime: añade `embudo_orders` a la publicación `supabase_realtime`
--     para que el panel de ventas y de caja reciban alertas al instante.
--
-- Reversión: reactivar métodos/cuentas USD, restaurar las funciones previas
-- y quitar la tabla de la publicación Realtime.

begin;
set local lock_timeout = '10s';

-- 1) Métodos de pago: solo Córdobas activos.
update public.payment_methods
   set is_active = false
 where currency in ('USD', 'BOTH');

-- Garantizar que el efectivo Córdobas queda activo y primero.
update public.payment_methods
   set is_active = true, display_order = 1
 where id = 'efectivo_nio';

-- Reordenar los NIO activos después del efectivo (o sea, mantener orden).
update public.payment_methods
   set display_order = display_order + 10
 where currency = 'NIO' and is_active and id <> 'efectivo_nio';

-- 2) RPC pública de métodos: solo NIO activos.
create or replace function public.tienda_metodos_pago()
returns table(id text, name text)
language sql
stable
security definer
set search_path to public, pg_temp
as $function$
  select pm.id, pm.name
    from public.payment_methods pm
   where pm.is_active
     and pm.currency = 'NIO'
   order by coalesce(pm.display_order, 999), pm.id;
$function$;

revoke all on function public.tienda_metodos_pago() from public;
grant execute on function public.tienda_metodos_pago() to anon, authenticated;

-- 3) Cuentas: apagar las cuentas en dólares.
update public.bank_accounts
   set is_active = false
 where currency = 'USD';

-- 4) Panel de cuentas: excluir cuentas y métodos USD.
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
  -- Solo cuentas en Córdobas; caja fuerte solo para admin (politica restrictiva).
  where a.currency = 'NIO'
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
  where m.currency = 'NIO';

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
      'transferRule', 'Una transferencia mueve plata entre dos cuentas: no es ingreso ni gasto. Se guarda la tasa NIO/USD usada.'
    )
  );
end $$;

revoke all on function public.finance_accounts_state(integer) from public, anon;
grant execute on function public.finance_accounts_state(integer) to authenticated;

-- 5) embudo_crear_orden: por defecto método NIO activo; source se acepta.
create or replace function public.embudo_crear_orden(p_payload jsonb)
 returns jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_full_name text;
  v_phone     text;
  v_email     text;
  v_plan_id   text;
  v_pay       text;
  v_source    text;
  v_plan      public.plans;
  v_terms     jsonb;
  v_items     jsonb;
  v_item      jsonb;
  v_prod      public.products;
  v_qty       integer;
  v_stock     integer;
  v_total     numeric(12,2) := 0;
  v_pid       text;
  v_member    uuid;
  v_out       public.embudo_orders;
begin
  if p_payload is null then raise exception 'PAYLOAD_INVALID'; end if;
  v_full_name := nullif(trim(coalesce(p_payload->>'full_name','')),'');
  v_phone     := nullif(regexp_replace(coalesce(p_payload->>'phone',''), '\D', '', 'g'),'');
  v_email     := nullif(trim(coalesce(p_payload->>'email','')),'');
  v_plan_id   := nullif(trim(coalesce(p_payload->>'plan_id','')),'');
  v_pay       := nullif(trim(coalesce(p_payload->>'pay_method','')),'');
  v_source    := coalesce(nullif(trim(coalesce(p_payload->>'source','')),''), 'web');

  if v_full_name is null or length(v_full_name) < 2 then
    raise exception 'NOMBRE_INVALIDO';
  end if;
  if v_phone is null or length(v_phone) < 6 then
    raise exception 'TELEFONO_INVALIDO';
  end if;

  if v_plan_id is not null then
    select * into v_plan from public.plans where id = v_plan_id and is_active;
    if not found then raise exception 'PLAN_NO_DISPONIBLE'; end if;
    v_terms := public.plan_validity_terms(v_plan.id);
    if v_terms is null or (v_terms->>'currency') is distinct from 'NIO'
       or (v_terms->>'amount') is null or (v_terms->>'amount')::numeric <= 0 then
      raise exception 'PLAN_NO_DISPONIBLE';
    end if;
    v_total := v_total + (v_terms->>'amount')::numeric;
  end if;

  v_items := '[]'::jsonb;
  if jsonb_typeof(coalesce(p_payload->'items','[]'::jsonb)) = 'array' then
    for v_item, v_qty in select it, coalesce((it->>'qty')::integer, 0)
                          from jsonb_array_elements(p_payload->'items') it loop
      if v_qty between 1 and 10 then
        select * into v_prod from public.products
         where id = (v_item->>'product_id')::uuid and status = 'activo';
        if found then
          select coalesce((
            select sum(m.qty)
              from public.stock_movements m
             where m.product_id = v_prod.id
          ), 0)::integer into v_stock;
          if v_stock < v_qty then
            raise exception 'STOCK_INSUFICIENTE';
          end if;
          v_items := v_items || jsonb_build_object(
            'product_id', v_prod.id, 'name', v_prod.name,
            'qty', v_qty, 'unit_price', v_prod.price,
            'total', round(v_prod.price * v_qty, 2));
          v_total := v_total + round(v_prod.price * v_qty, 2);
        end if;
      end if;
    end loop;
  end if;

  if v_plan_id is null and v_items = '[]'::jsonb then
    raise exception 'ORDEN_VACIA';
  end if;

  -- Método de pago: solo métodos NIO activos (Córdobas).
  if v_pay is null or not exists (
    select 1 from public.payment_methods
     where id = v_pay and is_active and currency = 'NIO') then
    select id into v_pay
      from public.payment_methods
     where is_active and currency = 'NIO'
     order by coalesce(display_order, 999), id
     limit 1;
  end if;
  if v_pay is null then
    raise exception 'SIN_METODO_PAGO';
  end if;

  if v_email is not null then
    select p.id into v_member
      from public.profiles p
     where lower(p.email) = lower(v_email)
     limit 1;
  end if;

  insert into public.embudo_orders (
    public_id, full_name, phone, email, member_id,
    plan_id, plan_name, plan_amount, plan_currency,
    items, total, currency, pay_method, source
  ) values (
    'PB' || upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 8)),
    v_full_name, v_phone, v_email, v_member,
    v_plan_id, v_plan.name_es, coalesce((v_terms->>'amount')::numeric, null),
    coalesce(v_terms->>'currency', null),
    v_items, round(v_total, 2), 'NIO', v_pay, v_source
  ) returning * into v_out;

  insert into public.embudo_leads (full_name, phone, email, source, interest, stage, order_id)
  values (v_full_name, v_phone, v_email, v_source, v_plan.name_es, 'nuevo', v_out.id)
  on conflict (phone) do update set
    full_name = excluded.full_name,
    email     = coalesce(excluded.email, embudo_leads.email),
    order_id  = excluded.order_id,
    stage     = case when embudo_leads.stage = 'nuevo' then 'nuevo' else embudo_leads.stage end,
    last_touch = now(),
    updated_at = now();

  return jsonb_build_object(
    'public_id', v_out.public_id, 'total', v_out.total,
    'currency', v_out.currency, 'plan_name', v_out.plan_name,
    'items', v_out.items,
    'instrucciones', (select value from public.embudo_config where key = 'instrucciones'));
end $function$;

-- 6) Realtime: incluir embudo_orders en la publicación para alertas.
alter publication supabase_realtime add table public.embudo_orders;

-- Notifica a los suscriptores para que recarguen la schema.
notify pgrst, 'reload schema';

commit;
