-- 00099_metodos_de_pago_solo_cordobas_dolares.sql
--
-- Per lo solicitado por el admin: los UNICOS métodos de pago activos son
-- Córdoba (Efectivo C$) y dólares (Efectivo US$). Transferencia y los
-- demás métodos (tarjeta, SINPE, Tigo, Claro, cripto) quedan DESACTIVADOS.
--
-- Solo se cambia is_active: se conservan los métodos y su historial
-- (las transacciones antiguas que los usaron quedan intactas, porque
-- payment_method_id se mantiene y no se borra nada).

-- 1) Desactivar TODO lo que no sea efectivo (cash).
update public.payment_methods
   set is_active = false
 where kind <> 'cash';

-- 2) Garantizar que los dos efectivos quedan activos (Córdoba y dólares).
update public.payment_methods
   set is_active = true
 where id in ('pm_cash_nio', 'pm_cash_usd');

-- 3) Orden de visualización: Córdoba primero, dólares segundo.
update public.payment_methods
   set sort_order = 1
 where id = 'pm_cash_nio';

update public.payment_methods
   set sort_order = 2
 where id = 'pm_cash_usd';
