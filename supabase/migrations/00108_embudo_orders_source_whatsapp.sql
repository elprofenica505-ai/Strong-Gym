-- 00108 — Fix checkout: source 'whatsapp' + insert de embudo_leads.
--
-- Dos bugs que impedían que un pedido del checkout se guardara:
--
-- 1) `embudo_orders.source` tenía un CHECK que solo permitía 'web'/'manual',
--    pero el checkout envía `source: "whatsapp"` y la RPC lo acepta tal cual.
--    El INSERT de la orden lanzaba 23514 (check_violation) → "No se pudo
--    enviar el pedido". Se amplia el CHECK para incluir 'whatsapp'.
--
-- 2) `embudo_crear_orden` (00107) insertaba en `embudo_leads` con las
--    columnas `stage` y `order_id`, que NO existen en esa tabla (tiene
--    `status` y no tiene `order_id`). El INSERT lanzaba 42703. Se reemplaza
--    la RPC con el insert corregido: usa `status` y omite `order_id`.

-- 1) source 'whatsapp' en embudo_orders.
alter table public.embudo_orders
  drop constraint if exists embudo_orders_source_check;

alter table public.embudo_orders
  add constraint embudo_orders_source_check
  check (source = any (array['web'::text, 'manual'::text, 'whatsapp'::text]));

-- 2) Reemplaza embudo_crear_orden con el insert de embudo_leads corregido.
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

  -- Insert de lead corregido: embudo_leads tiene `status` (no `stage`) y
  -- no tiene `order_id`. El lead queda 'nuevo'; si estaba 'descartado'
  -- vuelve a entrar al pipeline.
  insert into public.embudo_leads (
    full_name, phone, email, source, interest, status
  ) values (
    v_full_name, v_phone, v_email, v_source, v_plan.name_es, 'nuevo'
  )
  on conflict (phone) do update set
    full_name = excluded.full_name,
    email     = coalesce(excluded.email, embudo_leads.email),
    status    = case when embudo_leads.status = 'descartado'
                      then 'nuevo' else embudo_leads.status end,
    updated_at = now();

  return jsonb_build_object(
    'public_id', v_out.public_id, 'total', v_out.total,
    'currency', v_out.currency, 'plan_name', v_out.plan_name,
    'items', v_out.items,
    'instrucciones', (select value from public.embudo_config where key = 'instrucciones'));
end $function$;

-- Permisos (security definer, pero se mantienen los grants).
revoke all on function public.embudo_crear_orden(jsonb) from public;
grant execute on function public.embudo_crear_orden(jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
