-- 00103 — Validación de stock en el embudo de ventas (checkout público).
-- Reemplaza `embudo_crear_orden` y `embudo_confirmar_orden` para rechazar
-- con `STOCK_INSUFICIENTE` cuando el stock disponible del ledger
-- (`stock_movements`) no alcanza la cantidad pedida.
--
-- Mantenimiento de la seguridad ya vigente:
--  - Ambas funciones son SECURITY DEFINER con search_path seguro.
--  - `embudo_crear_orden` toma precio/nombre/stock desde la base (nunca del
--    navegador). `embudo_confirmar_orden` sigue siendo idempotente (SELECT
--    FOR UPDATE + request derivado por ítem) y valida que el cobro/stock
--    sólo se descuenta al confirmar aprobada.
--  - El stock NO se descuenta al agregar al carrito; sólo al confirmar.
--
-- Este archivo es aditivo respecto al modelo existente: no crea tablas
-- paralelas ni inventa contabilidad.

CREATE OR REPLACE FUNCTION public.embudo_crear_orden(p_payload jsonb)
 RETURNS jsonb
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

  if v_full_name is null or length(v_full_name) < 2 then
    raise exception 'NOMBRE_INVALIDO';
  end if;
  if v_phone is null or length(v_phone) < 6 then
    raise exception 'TELEFONO_INVALIDO';
  end if;

  -- Plan: precio y nombre SIEMPRE desde la base. Sólo planes con precio
  -- NIO publicado (el pase y las membresías de pesas). Boxeo se cobra en
  -- USD por recepción; no entra al checkout online en esta fase.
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

  -- Productos: cantidades, precios y STOCK desde la base (qty 1..10).
  v_items := '[]'::jsonb;
  if jsonb_typeof(coalesce(p_payload->'items','[]'::jsonb)) = 'array' then
    for v_item, v_qty in select it, coalesce((it->>'qty')::integer, 0)
                          from jsonb_array_elements(p_payload->'items') it loop
      if v_qty between 1 and 10 then
        select * into v_prod from public.products
         where id = (v_item->>'product_id')::uuid and status = 'activo';
        if found then
          -- 00103: rechazar si no hay stock suficiente en el ledger.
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

  -- Método de pago: debe existir y estar activo (SINPE/transferencias).
  -- Sin id válido NO se asume 'pm_sinpe' a ciegas: se elige el mejor método
  -- activo disponible y sólo falla si no hay ninguno.
  if v_pay is null or not exists (
    select 1 from public.payment_methods where id = v_pay and is_active) then
    select id into v_pay
      from public.payment_methods
     where is_active
     order by (id like '%sinpe%') desc,
              coalesce(display_order, 999),
              id
     limit 1;
  end if;
  if v_pay is null then
    raise exception 'SIN_METODO_PAGO';
  end if;

  -- Si el visitante ya tiene cuenta en la app, enlazamos la orden.
  if v_email is not null then
    select p.id into v_member
      from public.profiles p
     where lower(p.email) = lower(v_email)
     limit 1;
  end if;

  insert into public.embudo_orders (
    public_id, full_name, phone, email, member_id,
    plan_id, plan_name, plan_amount, plan_currency,
    items, total, currency, pay_method
  ) values (
    'PB' || upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 8)),
    v_full_name, v_phone, v_email, v_member,
    v_plan_id, v_plan.name_es, coalesce((v_terms->>'amount')::numeric, null),
    coalesce(v_terms->>'currency', null),
    v_items, round(v_total, 2), 'NIO', v_pay
  ) returning * into v_out;

  -- El lead nace con la orden: comprador en potencia, nunca se pierde.
  insert into public.embudo_leads (full_name, phone, email, source, interest, stage, order_id)
  values (v_full_name, v_phone, v_email, 'checkout', v_plan.name_es, 'nuevo', v_out.id)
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

CREATE OR REPLACE FUNCTION public.embudo_confirmar_orden(p_order_id uuid, p_cuenta text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.embudo_orders;
  v_uid uuid := auth.uid();
  v_client uuid;
  v_tx uuid;
  v_producto jsonb;
  v_idx integer;
  v_cuenta text;
  v_request uuid;
  v_stock integer;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into o from public.embudo_orders
   where id = p_order_id for update;
  if not found then raise exception 'ORDEN_NO_ENCONTRADA'; end if;
  if o.status = 'pagada' then
    -- Idempotente: devolver el estado actual sin duplicar nada.
    return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', o.client_id);
  end if;
  if o.status <> 'por_verificar' and o.status <> 'pendiente' then
    raise exception 'ORDEN_NO_CONFIRMABLE';
  end if;

  -- Cliente: enlazar por teléfono; si no existe, crearlo.
  select c.id into v_client from public.gym_clients c
   where c.phone = o.phone or (o.email is not null and lower(c.email) = lower(o.email))
   order by c.client_number limit 1;
  if v_client is null then
    insert into public.gym_clients (full_name, phone, email, profile_id)
    values (o.full_name, o.phone, o.email, o.member_id)
    returning id into v_client;
  elsif o.member_id is not null then
    update public.gym_clients set profile_id = coalesce(profile_id, o.member_id)
     where id = v_client and profile_id is null;
  end if;

  -- Sin cuenta explícita NO se asume 'cta_caja_nio' a ciegas: se elige la
  -- mejor caja NIO activa y sólo falla si no hay ninguna cuenta activa.
  v_cuenta := nullif(trim(coalesce(p_cuenta, '')), '');
  if v_cuenta is null then
    select id into v_cuenta
      from public.bank_accounts
     where is_active and currency = 'NIO'
     order by (account_type = 'caja_fuerte') desc, coalesce(display_order, 999), id
     limit 1;
    if v_cuenta is null then raise exception 'SIN_CUENTA_NIO'; end if;
  end if;

  -- 1) La membresía por el cauce canónico: cobro con finance_record_movement
  --    y la membresía con plan_register_segment. El request hace de idempotencia.
  if o.plan_id is not null then
    v_tx := public.finance_record_movement(
      o.id, 'service_income', v_client, o.plan_amount, o.plan_currency,
      o.pay_method, v_cuenta, 'Venta online ' || o.public_id, 1);
    perform public.plan_register_segment(
      v_client, o.plan_id, o.plan_amount, o.plan_currency, o.id, v_tx, 'crm');
  end if;

  -- 2) Los productos: cobro con request DERIVADO por ítem (idempotencia por
  --    ítem), chequeo de STOCK y salida de stock como en la ficha CRM.
  for v_idx, v_producto in
    select t.ord, t.val from jsonb_array_elements(o.items) with ordinality as t(val, ord)
  loop
    -- 00103: rechazar si el stock disponible no alcanza la cantidad pedida.
    select coalesce((
      select sum(m.qty)
        from public.stock_movements m
       where m.product_id = (v_producto->>'product_id')::uuid
    ), 0)::integer into v_stock;
    if v_stock < (v_producto->>'qty')::integer then
      raise exception 'STOCK_INSUFICIENTE';
    end if;

    v_request := substr(md5(o.id::text || ':item:' || v_idx::text), 1, 32)::uuid;
    perform public.finance_record_movement(
      v_request, 'service_income', v_client, (v_producto->>'total')::numeric, 'NIO',
      o.pay_method, v_cuenta,
      'Venta online ' || o.public_id || ' · ' || (v_producto->>'name'), 1);
    insert into public.stock_movements (product_id, kind, qty, unit_price, client_id)
    values ((v_producto->>'product_id')::uuid, 'venta', -((v_producto->>'qty')::integer),
            (v_producto->>'unit_price')::numeric, v_client);
  end loop;

  update public.embudo_orders
     set status = 'pagada', client_id = v_client,
         confirmed_by = v_uid, confirmed_at = now(), updated_at = now()
   where id = o.id;

  -- El lead que compró se cierra solo.
  update public.embudo_leads
     set stage = 'comprador', client_id = v_client, order_id = o.id,
         last_touch = now(), updated_at = now()
   where phone = o.phone and stage <> 'comprador';

  return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', v_client);
end $function$;

-- Mantener los permisos de las funciones del embudo (security definer ya
-- protege; sólo aseguramos que no se revoque execute a personal).
GRANT EXECUTE ON FUNCTION public.embudo_crear_orden(jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.embudo_confirmar_orden(uuid, text) TO authenticated;
