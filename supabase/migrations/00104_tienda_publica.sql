-- 00104 — Tienda pública (carrito/checkout) para Strong Fitness Gym.
-- Añade las RPC públicas que exponen el catálogo de productos activos con
-- precio y disponibilidad (stock calculado del ledger) y los métodos de
-- pago activos, sin exponer datos sensibles (costos internos, notas, IDs
-- internos de transacción). Las RPC son security definer con search_path
-- seguro; RLS no se aplica a security definer, pero no devuelven nada
-- sensible y son la única forma de que el visitante anónimo consuma el
-- catálogo (la tabla `products` es de personal).
--
-- No toca las tablas existentes ni las RPC del embudo. Es aditivo.

-- Stock disponible por producto: la suma del ledger `stock_movements`
-- (entradas positivas, ventas negativas). No existe columna `stock` en
-- `products`; el stock real vive en los movimientos.
CREATE OR REPLACE FUNCTION public.tienda_catalogo()
RETURNS TABLE(
  id uuid,
  name text,
  category text,
  price numeric,
  image_data text,
  stock integer,
  stock_min integer,
  disponible boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $function$
  select
    p.id,
    p.name,
    p.category,
    p.price,
    p.image_data,
    coalesce((
      select sum(m.qty)
        from public.stock_movements m
       where m.product_id = p.id
    ), 0)::integer as stock,
    p.stock_min,
    (
      coalesce((
        select sum(m.qty)
          from public.stock_movements m
         where m.product_id = p.id
      ), 0) >= p.stock_min
    ) as disponible
  from public.products p
 where p.status = 'activo'
 order by p.category, p.name;
$function$;

-- Métodos de pago activos, en el orden de despliegue (SINPE primero).
CREATE OR REPLACE FUNCTION public.tienda_metodos_pago()
RETURNS TABLE(id text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $function$
  select pm.id, pm.name
    from public.payment_methods pm
   where pm.is_active
   order by coalesce(pm.display_order, 999), pm.id;
$function$;

-- Acceso para visitante anónimo y autenticado (la tienda es pública sin
-- login). No se grant a nada más; security definer ya protege el body.
REVOKE ALL ON FUNCTION public.tienda_catalogo() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tienda_metodos_pago() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tienda_catalogo() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tienda_metodos_pago() TO anon, authenticated;

-- Índice de apoio para calcular el stock por producto sin recorrer todo
-- el ledger (sólo aditivo; si ya existe, no se duplica).
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_created
  ON public.stock_movements (product_id, created_at);
