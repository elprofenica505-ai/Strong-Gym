-- 00111 — Boxeo se cobra en córdobas y tasa base USD/NIO a 36.70
-- Mantiene `plans.price` como referencia histórica en USD. El importe
-- publicado y el que activa la vigencia pasan a NIO para que cobros y web
-- coincidan. Con el precio auditado actual de US$20, la conversión es C$734.

begin;
set local lock_timeout = '5s';

do $$
declare
  v_usd numeric(12, 2);
  v_nio numeric(12, 2);
  v_currency text;
begin
  select price, validity_currency into v_usd, v_currency
    from public.plans
   where slug = 'boxeo'
     and period = 'month'
     and is_active
   for update;

  if not found then
    raise exception 'BOXING_PLAN_NOT_FOUND';
  end if;
  -- No pisar un precio que la administración ya haya fijado en córdobas.
  if v_currency = 'NIO' then
    return;
  end if;
  if v_usd is null or v_usd <= 0 then
    raise exception 'BOXING_USD_PRICE_INVALID';
  end if;

  -- Tasa de cambio base indicada por el gimnasio: C$36.70 por US$1.
  v_nio := round(v_usd * 36.70, 2);

  update public.plans
     set price_nio = v_nio,
         validity_currency = 'NIO',
         validity_amount = v_nio,
         updated_at = now()
   where slug = 'boxeo'
     and period = 'month'
     and is_active;
end $$;

commit;
notify pgrst, 'reload schema';
