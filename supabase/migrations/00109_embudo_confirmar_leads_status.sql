-- 00109 — Fix(embudo): embudo_confirmar_orden fallaba siempre con
-- `column "stage" does not exist` (SQLSTATE 42703) en el UPDATE final de
-- embudo_leads, porque esa tabla NO tiene `stage` (ni `client_id`,
-- `order_id`, `last_touch`): usa `status` con CHECK
-- (nuevo/contactado/interesado/visitado/cliente/descartado).
-- Ese error revertía TODA la confirmación (cobro, stock y estado), que es el
-- bug "Confirmar no hace nada". La 00108 ya había corregido el INSERT de
-- leads; este fix correge el UPDATE que quedó con columns inexistentes.
-- El lead que compra se marca como `cliente`.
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
    -- 00105: rechazar si el stock disponible no alcanza la cantidad pedida.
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

  -- 00109: embudo_leads usa `status` (CHECK: nuevo/contactado/interesado/
  -- visitado/cliente/descartado), NO `stage`. No tiene client_id/order_id/
  -- last_touch. El lead que compró se marca como cliente.
  update public.embudo_leads
     set status = 'cliente', updated_at = now()
   where phone = o.phone and status <> 'cliente';

  return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', v_client);
end $function$;

-- Mantener permisos (security definer ya protege).
GRANT EXECUTE ON FUNCTION public.embudo_confirmar_orden(uuid, text) TO authenticated;
