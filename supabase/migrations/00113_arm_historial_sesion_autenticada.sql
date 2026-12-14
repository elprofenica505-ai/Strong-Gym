-- ARM: al reutilizar el hilo de una persona autenticada, el token de la
-- sesión actual puede ser distinto del token que creó el hilo. El envío ya
-- reutiliza el hilo por auth.uid(); el historial debe aplicar la misma regla
-- para que el endpoint no responda ARM_INDISPONIBLE tras guardar el mensaje.
begin;
set local lock_timeout = '5s';

create or replace function public.arm_historial(
  p_token uuid,
  p_limite integer default 200
)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'contacto', jsonb_build_object(
      'full_name', t.full_name,
      'phone',     t.phone,
      'socio',     t.user_id is not null,
      'status',    t.status
    ),
    'mensajes', coalesce((
      select jsonb_agg(row_to_json(x) order by x.created_at)
      from (
        select m.role, m.text, m.created_at
          from public.arm_messages m
         where m.thread_id = t.id
         order by m.created_at desc
         limit greatest(least(coalesce(p_limite, 200), 500), 1)
      ) x
    ), '[]'::jsonb)
  )
  from public.arm_threads t
  where t.visitor_token = p_token
     or (auth.uid() is not null and t.user_id = auth.uid())
  -- Match the thread reused by arm_hilo_visitante/arm_enviar_visitante
  -- before considering an older anonymous thread carrying this session token.
  order by (t.user_id = auth.uid()) desc, t.created_at
  limit 1;
$$;

revoke all on function public.arm_historial(uuid, integer) from public, anon, authenticated;
grant execute on function public.arm_historial(uuid, integer) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
