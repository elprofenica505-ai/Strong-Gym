-- 00102: catálogo PÚBLICO para el asistente ARM (planes + productos).
--
-- `products` es una tabla de personal (RLS: crm_is_staff) y `plans` expone
-- `price`/`price_nio` autenticados. El visitante anónimo del widget
-- necesita ver los precios comerciales reales; esta RPC `security definer`
-- devuelve exclusivamente campos públicos — jamás costos, márgenes,
-- atributos internos, imágenes ni PII.
--
-- Inmutable: no toca datos existentes ni migraciones anteriores.

create or replace function public.arm_datos_publicos()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'planes', (
      select jsonb_agg(jsonb_build_object(
        'slug',       p.slug,
        'name',       coalesce(p.name_es, p.name_en),
        'price',      coalesce(p.price_nio, p.price),
        'currency',   case when p.price_nio is not null then 'NIO' else 'USD' end,
        'period',     p.period,
        'is_popular', p.is_popular
      ))
      from (
        select slug, name_es, name_en, price, price_nio, period, is_popular
        from public.plans
        where is_active = true
        order by sort_order
        limit 6
      ) p
    ),
    'productos', (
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
    )
  );
$$;

revoke all on function public.arm_datos_publicos() from public, anon, authenticated;
grant execute on function public.arm_datos_publicos() to anon, authenticated;
