-- Funciones del embudo que en la base real vienen de 00100_ventas_embudo
-- (no están en el repo local). Se reconstruyen aquí con el comportamiento
-- real para que las pruebas SQL de 00102/00103 sean posibles.

create or replace function public.embudo_informar_pago(p_public_id text, p_reference text, p_note text DEFAULT NULL::text)
 returns jsonb
 language plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid; v_status text;
begin
  p_reference := nullif(trim(coalesce(p_reference,'')),'');
  if p_reference is null or length(p_reference) < 4 then
    raise exception 'REFERENCIA_INVALIDA';
  end if;
  select id, status into v_id, v_status
    from public.embudo_orders where public_id = p_public_id;
  if not found then raise exception 'ORDEN_NO_ENCONTRADA'; end if;
  if v_status not in ('pendiente','por_verificar') then
    raise exception 'ORDEN_NO_PENDIENTE';
  end if;
  update public.embudo_orders
     set status = 'por_verificar', pay_reference = left(p_reference,120),
         pay_notified_at = now(), updated_at = now()
   where id = v_id;
  return jsonb_build_object('public_id', p_public_id, 'status', 'por_verificar');
end $function$;

create or replace function public.embudo_estado_orden(p_public_id text)
 returns jsonb
 language plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status
    from public.embudo_orders where public_id = p_public_id;
  if not found then raise exception 'ORDEN_NO_ENCONTRADA'; end if;
  return jsonb_build_object('public_id', p_public_id, 'status', v_status);
end $function$;

create or replace function public.embudo_cancelar_orden(p_order_id uuid, p_nota text DEFAULT NULL::text)
 returns jsonb
 language plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o public.embudo_orders;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_nota is not null and length(trim(p_nota)) = 0 then p_nota := null; end if;
  select * into o from public.embudo_orders where id = p_order_id for update;
  if not found then raise exception 'ORDEN_NO_ENCONTRADA'; end if;
  if o.status = 'cancelada' then
    return jsonb_build_object('id', o.id, 'status', 'cancelada', 'ya_estaba', true);
  end if;
  if o.status = 'pagada' then raise exception 'ORDEN_YA_PAGADA'; end if;
  update public.embudo_orders
     set status = 'cancelada', staff_note = left(coalesce(p_nota, o.staff_note), 500),
         updated_at = now()
   where id = o.id;
  return jsonb_build_object('id', o.id, 'status', 'cancelada', 'ya_estaba', false);
end $function$;
