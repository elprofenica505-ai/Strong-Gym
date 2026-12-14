-- Los planes nutricionales se crean y editan desde la ficha del cliente por
-- un entrenador autorizado o por administración. La ruta/API ya no ofrece la
-- acción de auto-cálculo del cliente; cerrar también el acceso RPC directo.
begin;
set local lock_timeout = '5s';

revoke all on function public.nutrition_self_calculate(
  text, jsonb, jsonb, jsonb, jsonb, jsonb
) from public, anon, authenticated;

commit;
