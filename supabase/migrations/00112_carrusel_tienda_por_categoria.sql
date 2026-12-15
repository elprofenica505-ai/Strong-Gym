-- 00112 — Vitrina pública única, curada desde inventario y segmentada por categoría.
-- El precio visible sigue siendo products.price; el checkout vuelve a validar
-- precio y stock en la RPC de creación de órdenes. Ocultar un producto del
-- carrusel no lo desactiva ni lo elimina del inventario.

begin;
set local lock_timeout = '5s';

alter table public.products
  add column if not exists online_brand text not null default '',
  add column if not exists online_category text,
  add column if not exists online_featured boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.products'::regclass and conname = 'products_online_brand_length') then
    alter table public.products add constraint products_online_brand_length
      check (char_length(online_brand) <= 80);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.products'::regclass and conname = 'products_online_category_valid') then
    alter table public.products add constraint products_online_category_valid
      check (online_category is null or online_category in ('suplementos', 'bebidas', 'equipamiento', 'ropa-deportiva'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.products'::regclass and conname = 'products_online_featured_ready') then
    alter table public.products add constraint products_online_featured_ready
      check (not online_featured or (online_category is not null and length(trim(online_brand)) > 0));
  end if;
end;
$$;

comment on column public.products.online_brand is
  'Marca mostrada en la ficha corta del carrusel público.';
comment on column public.products.online_category is
  'Categoría curada de la vitrina pública: suplementos, bebidas, equipamiento o ropa-deportiva.';
comment on column public.products.online_featured is
  'Si true, se publica en el carrusel online. False sólo lo oculta de la vitrina; no cambia inventario.';

create index if not exists products_online_showcase_idx
  on public.products (online_category, name)
  where online_featured and status = 'activo';

create or replace function public.product_storefront_set(
  p_product uuid,
  p_brand text,
  p_category text,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_id uuid;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_product is null
    or p_brand is null
    or char_length(btrim(p_brand)) > 80
    or p_enabled is null
    or (p_category is not null and p_category not in ('suplementos', 'bebidas', 'equipamiento', 'ropa-deportiva'))
    or (p_enabled and (length(btrim(p_brand)) = 0 or p_category is null)) then
    raise exception 'INVALID_STOREFRONT';
  end if;

  update public.products
     set online_brand = btrim(p_brand),
         online_category = p_category,
         online_featured = p_enabled,
         updated_at = now()
   where id = p_product
   returning id into v_id;
  if v_id is null then raise exception 'NOT_FOUND'; end if;

  return jsonb_build_object('id', v_id, 'online_featured', p_enabled);
end;
$$;

revoke all on function public.product_storefront_set(uuid, text, text, boolean) from public, anon;
grant execute on function public.product_storefront_set(uuid, text, text, boolean) to authenticated;

-- La interfaz del inventario recibe sólo los campos de promoción, no cambia
-- la regla de caja/venta ni expone el costo en la tienda pública.
create or replace function public.product_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'category', p.category,
      'subcategory', p.subcategory,
      'attributes', p.attributes,
      'status', p.status,
      'cost', p.cost,
      'price', p.price,
      'profit', p.profit,
      'stock', public.product_stock_of(p.id),
      'stock_min', p.stock_min,
      'low_stock', public.product_stock_of(p.id) <= p.stock_min,
      'image_data', p.image_data,
      'brand', p.online_brand,
      'storefront_category', p.online_category,
      'storefront_enabled', p.online_featured
    ) order by p.category, p.name)
    from public.products p
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.product_list() from public, anon;
grant execute on function public.product_list() to authenticated;

-- Catálogo público limitado a productos promovidos. La disponibilidad es
-- sólo orientativa; embudo_crear_orden vuelve a bloquear y validar stock/precio.
create or replace function public.tienda_carrusel_catalogo()
returns table(
  id uuid,
  name text,
  category text,
  brand text,
  online_category text,
  price numeric,
  image_data text,
  stock integer,
  disponible boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    p.id,
    p.name,
    p.category,
    p.online_brand,
    p.online_category,
    p.price,
    p.image_data,
    s.stock,
    s.stock > 0 as disponible
  from public.products p
  cross join lateral (
    select coalesce(sum(m.qty), 0)::integer as stock
    from public.stock_movements m
    where m.product_id = p.id
  ) s
  where p.status = 'activo'
    and p.online_featured
    and p.price > 0
  order by p.online_category, p.name, p.id;
$$;

revoke all on function public.tienda_carrusel_catalogo() from public;
grant execute on function public.tienda_carrusel_catalogo() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
