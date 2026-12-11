-- 00099 · Rol superadmin (superadministrador).
--
-- Objetivo: el dueño del sistema tiene un rol por encima de administrador.
-- `superadmin` es un superconjunto estricto de `admin` en TODAS las guardias:
-- mismos permisos de panel, finanzas, RLS y RPC, más el poder de otorgar o
-- quitar el rol `superadmin` (nadie más puede hacerlo).
--
-- Decisiones:
-- * Sólo un superadmin puede asignar o revocar `superadmin`
--   (SUPERADMIN_ONLY): un administrador no se auto-promueve ni degrada a un
--   superadmin. El resto de reglas de admin_set_role se conservan
--   (SELF_ROLE_CHANGE, INVALID_ROLE, NOT_FOUND, LAST_ADMIN).
-- * LAST_ADMIN cuenta administradores y superadmins juntos: nunca queda el
--   sistema sin cuentas con poder de administrador.
-- * Se exige MFA (aal2) igual que admin (is_superadmin lo requiere) y el rol
--   no se ofrece en el formulario de personal (staff_save): el primero se
--   asigna por SQL aprobado y los siguientes desde la pantalla de Roles.
-- * Cambios: is_superadmin() nueva; is_admin(), is_staff(), crm_is_staff(),
--   is_staff_profile(), admin_set_role(), crm_protect_profile_role(),
--   trainer_search_clients(), request_trainer_access(), crm_update_client(),
--   generate_week_sessions(), finance_debt_record() (apertura) y
--   finance_debt_detail_before_cash() (canOpen).
-- * El enum `user_role` ya existía en producción con 6 valores;
--   `add value if not exists` lo hace idempotente e inocuo en producción y
--   necesario en instalaciones nuevas (00001 sólo crea member/staff/admin).
--
-- Reversión: restaurar con `create or replace` las versiones previas de cada
-- función (00028, 00033, 00034, 00036, 00067, 00075). El valor del enum no
-- se puede borrar con DDL estándar de PostgreSQL; queda inerte si las
-- funciones dejan de reconocerlo.

alter type public.user_role add value if not exists 'superadmin';

begin;
set local lock_timeout = '5s';

-- 1) Helper: quién es superadministrador (exige MFA, como is_admin).
create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
     and exists(select 1 from public.profiles where id = auth.uid() and role::text = 'superadmin');
$$;
revoke all on function public.is_superadmin() from public, anon;
grant execute on function public.is_superadmin() to authenticated;

-- 2) Guardias de personal: superadmin entra en admin y en staff.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
     and exists(select 1 from public.profiles where id = auth.uid() and role::text in ('admin', 'superadmin'));
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
     and exists(select 1 from public.profiles where id = auth.uid() and role::text in ('admin', 'cashier', 'superadmin'));
$$;

create or replace function public.crm_is_staff()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
     and exists(select 1 from public.profiles where id = auth.uid() and role::text in ('admin', 'cashier', 'superadmin'));
$$;

-- 3) La ficha de un superadmin no aparece como cliente.
create or replace function public.is_staff_profile(p_profile uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.profiles where id = p_profile and role::text in ('trainer', 'cashier', 'admin', 'superadmin'));
$$;
revoke all on function public.is_staff_profile(uuid) from public, anon;
grant execute on function public.is_staff_profile(uuid) to authenticated;

-- 4) Cambiar el rol de una cuenta lo hace sólo admin o superadmin
--    (dispara sobre profiles.role; admin_set_role depende de esto).
create or replace function public.crm_protect_profile_role()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null
    and not exists(select 1 from public.profiles where id=auth.uid() and role::text in ('admin', 'superadmin')) then
    raise exception 'ADMIN_ONLY';
  end if;
  return new;
end $$;
revoke all on function public.crm_protect_profile_role() from public;

-- 5) Asignación de roles: allowlist con superadmin y guardia SUPERADMIN_ONLY.
create or replace function public.admin_set_role(p_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $$
declare v_old text; v_admins integer;
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if p_role not in ('member', 'cashier', 'trainer', 'admin', 'superadmin') then raise exception 'INVALID_ROLE'; end if;
  if p_id is null or p_id = auth.uid() then raise exception 'SELF_ROLE_CHANGE'; end if;
  select role::text into v_old from public.profiles where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_old = p_role then return; end if;
  -- Sólo un superadministrador otorga o quita el rol superadmin.
  if (p_role = 'superadmin' or v_old = 'superadmin') and not public.is_superadmin() then
    raise exception 'SUPERADMIN_ONLY';
  end if;
  if v_old in ('admin', 'superadmin') then
    select count(*) into v_admins from public.profiles where role::text in ('admin', 'superadmin');
    if v_admins <= 1 then raise exception 'LAST_ADMIN'; end if;
  end if;
  update public.profiles set role = p_role::public.user_role where id = p_id;
  if p_role in ('trainer', 'cashier', 'admin', 'superadmin') then
    update public.gym_clients set status = 'cancelled', updated_at = now()
     where profile_id = p_id and status <> 'cancelled';
  end if;
  insert into public.role_changes(target_id, old_role, new_role, changed_by)
    values (p_id, v_old, p_role, auth.uid());
end $$;
revoke all on function public.admin_set_role(uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

-- 6) Búsquedas de personal: la ficha de un superadmin se excluye como cliente.
create or replace function public.trainer_search_clients(p_query text)
returns table(client_id uuid, full_name text, my_status text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_q text := lower(coalesce(trim(p_query), ''));
begin
  if not public.is_trainer() then raise exception 'AUTH'; end if;
  if not public.trainer_request_enabled() then raise exception 'PERMISSION_DISABLED'; end if;
  if length(v_q) < 3 then raise exception 'QUERY_TOO_SHORT'; end if;
  return query
    select c.id, c.full_name,
      (select a.status from public.trainer_client_access a
         where a.trainer_id = auth.uid() and a.client_id = c.id and a.status in ('pending', 'approved')
         order by a.created_at desc limit 1)
    from public.gym_clients c
    where c.status = 'active'
      and not exists (select 1 from public.profiles p
                       where p.id = c.profile_id and p.role::text in ('trainer', 'cashier', 'admin', 'superadmin'))
      and lower(c.full_name) like '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    order by lower(c.full_name)
    limit 10;
end $$;
revoke all on function public.trainer_search_clients(text) from public, anon;
grant execute on function public.trainer_search_clients(text) to authenticated;

create or replace function public.request_trainer_access(p_trainer uuid, p_client uuid, p_reason text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $$
declare v_caller uuid := auth.uid(); v_id uuid; v_status text; v_existing record;
begin
  if not (public.is_trainer() or public.is_cashier()) then raise exception 'AUTH'; end if;
  if public.is_trainer() and p_trainer is distinct from v_caller then raise exception 'AUTH'; end if;
  if public.is_trainer() and not public.trainer_request_enabled() then raise exception 'PERMISSION_DISABLED'; end if;
  if p_trainer is null or not exists(select 1 from public.profiles where id = p_trainer and role = 'trainer') then
    raise exception 'INVALID_TRAINER';
  end if;
  if p_reason is not null and length(p_reason) > 300 then raise exception 'INVALID_REASON'; end if;

  select status into v_status from public.gym_clients where id = p_client;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_status <> 'active' then raise exception 'INACTIVE_CLIENT'; end if;
  if exists (select 1 from public.gym_clients g join public.profiles p on p.id = g.profile_id
              where g.id = p_client and p.role::text in ('trainer', 'cashier', 'admin', 'superadmin')) then
    raise exception 'NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_trainer::text || ':' || p_client::text, 0));
  select id, status into v_existing from public.trainer_client_access
    where trainer_id = p_trainer and client_id = p_client and status in ('pending', 'approved');
  if found then
    if v_existing.status = 'approved' then raise exception 'ALREADY_APPROVED'; end if;
    return v_existing.id;
  end if;

  insert into public.trainer_client_access(trainer_id, client_id, requested_by, requested_via, reason)
    values (p_trainer, p_client, v_caller,
            case when public.is_trainer() then 'trainer' else 'cashier' end, p_reason)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.request_trainer_access(uuid, uuid, text) from public, anon;
grant execute on function public.request_trainer_access(uuid, uuid, text) to authenticated;

-- 7) CRM: cambiar categoría es de admin o superadmin.
create or replace function public.crm_update_client(p_id uuid, p_name text, p_phone text, p_email text, p_category text, p_status text, p_plan text, p_notes text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old_row public.gym_clients;
  v_admin boolean;
  v_today date := public.plan_local_today();
  v_shift integer := 0;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into old_row from public.gym_clients where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select role::text in ('admin', 'superadmin') into v_admin from public.profiles where id = auth.uid();
  if p_category <> old_row.category and not coalesce(v_admin, false) then raise exception 'ADMIN_ONLY'; end if;
  if p_email is not null and trim(p_email) <> '' and p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'INVALID_EMAIL'; end if;

  if p_status = 'frozen' and old_row.status <> 'frozen' then
    update public.gym_clients set full_name = trim(p_name), phone = nullif(trim(p_phone), ''), email = nullif(lower(trim(p_email)), ''),
      category = p_category, status = p_status, plan_id = nullif(p_plan, ''), notes = coalesce(p_notes, ''),
      frozen_since = v_today, updated_at = now() where id = p_id;
  elsif old_row.status = 'frozen' and p_status = 'active' then
    if old_row.frozen_since is not null then
      v_shift := v_today - old_row.frozen_since;
    end if;
    if v_shift > 0 then
      update public.payment_plans
         set started_on = started_on + v_shift, expires_on = expires_on + v_shift
       where client_id = p_id and expires_on >= old_row.frozen_since;
    end if;
    update public.gym_clients set full_name = trim(p_name), phone = nullif(trim(p_phone), ''), email = nullif(lower(trim(p_email)), ''),
      category = p_category, status = p_status, plan_id = nullif(p_plan, ''), notes = coalesce(p_notes, ''),
      frozen_since = null, updated_at = now() where id = p_id;
  else
    update public.gym_clients set full_name = trim(p_name), phone = nullif(trim(p_phone), ''), email = nullif(lower(trim(p_email)), ''),
      category = p_category, status = p_status, plan_id = nullif(p_plan, ''), notes = coalesce(p_notes, ''),
      updated_at = now() where id = p_id;
  end if;

  insert into public.client_events(client_id, action, details, actor_id) values(p_id, 'updated',
    jsonb_build_object('category_before', old_row.category, 'category_after', p_category,
      'status_before', old_row.status, 'status_after', p_status,
      'frozen_days_shifted', v_shift), auth.uid());
end $$;

-- 8) Generar sesiones de la semana: admin, superadmin o staff legado.
create or replace function public.generate_week_sessions(p_monday date)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted integer := 0;
  v_slot record;
  v_start timestamptz;
  v_coach text;
  v_duration integer;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role::text in ('admin', 'superadmin', 'staff')
  ) and auth.uid() is not null then
    raise exception 'AUTH: sólo el staff puede generar horarios';
  end if;

  for v_slot in
    select s.*, c.slug, c.duration_min as class_duration, c.capacity as class_capacity
    from public.class_schedule_slots s
    join public.classes c on c.id = s.class_id and c.is_active
    where s.is_active
      and (s.valid_from is null or s.valid_from <= p_monday + s.day_of_week)
      and (s.valid_to is null or s.valid_to >= p_monday + s.day_of_week)
    order by s.day_of_week, s.start_time, c.sort_order
  loop
    -- `fecha + hora` sin zona, interpretada como hora local de Managua.
    v_start := ((p_monday + v_slot.day_of_week) + v_slot.start_time)
               at time zone 'America/Managua';

    if exists (
      select 1 from public.sessions
      where class_id = v_slot.class_id and starts_at = v_start
    ) then
      continue;
    end if;

    v_coach := v_slot.coach_id;
    if v_coach is null then
      select id into v_coach
      from public.coaches
      where is_active and v_slot.slug = any (specialties)
      order by id
      limit 1;
    end if;

    v_duration := coalesce(v_slot.duration_min, v_slot.class_duration);

    -- Lo bloqueado no se programa: feriado, cierre, vacaciones o enfermedad.
    if public._session_blocked(
         v_slot.class_id,
         v_coach,
         v_start,
         v_start + make_interval(mins => v_duration)
       ) then
      continue;
    end if;

    insert into public.sessions (class_id, coach_id, starts_at, ends_at, capacity, room)
    values (
      v_slot.class_id,
      v_coach,
      v_start,
      v_start + make_interval(mins => v_duration),
      coalesce(v_slot.capacity, v_slot.class_capacity),
      coalesce(nullif(trim(v_slot.room), ''), 'Salón principal')
    );

    v_inserted := v_inserted + 1;
  end loop;

  return v_inserted;
end $$;

revoke all on function public.generate_week_sessions(date) from public, anon;
grant execute on function public.generate_week_sessions(date) to authenticated;

-- 9) Deudas: la apertura de saldo es de admin o superadmin.
create or replace function public.finance_debt_record(
  p_request uuid,p_kind text,p_client uuid,p_amount numeric,p_currency text,p_concept text,
  p_method text default null,p_account text default null,p_fx numeric default null,p_open jsonb default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp set lock_timeout='5s' as $$
declare v_actor uuid:=auth.uid(); v_actor_name text; v_role text; v_client public.gym_clients;
  v_payload jsonb; v_existing public.client_debt_entries; v_before jsonb; v_after jsonb;
  v_balance jsonb; v_debt numeric; v_next numeric; v_id uuid:=gen_random_uuid(); v_tx uuid;
  v_receipt jsonb; v_at timestamptz:=clock_timestamp(); v_key text; v_n numeric;
begin
  select full_name,role::text into v_actor_name,v_role from public.profiles where id=v_actor for share;
  if not found or not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_request is null then raise exception 'INVALID_REQUEST'; end if;
  v_payload:=jsonb_build_object('kind',p_kind,'client',p_client,'amount',p_amount,'currency',p_currency,
    'concept',trim(p_concept),'method',p_method,'account',p_account,'fx',p_fx,'opening',p_open);
  perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
  select * into v_existing from public.client_debt_entries where request_id=p_request;
  if found then
    if v_existing.payload is distinct from v_payload then raise exception 'REQUEST_CONFLICT'; end if;
    return v_existing.receipt;
  end if;
  if exists(select 1 from public.finance_entries where request_id=p_request) then raise exception 'REQUEST_CONFLICT'; end if;
  if not public.finance_debt_ready() then raise exception 'FINANCE_REVIEW_REQUIRED'; end if;
  if p_kind is null or p_kind not in ('opening','charge','payment') or p_client is null
    or p_concept is null or length(trim(p_concept)) not between 2 and 200 then raise exception 'INVALID_DEBT'; end if;
  if p_kind='opening' then
    if v_role not in ('admin', 'superadmin') then raise exception 'ADMIN_REQUIRED'; end if;
    if p_amount is not null or p_currency is not null or p_method is not null or p_account is not null or p_fx is not null
      or p_open is null or jsonb_typeof(p_open)<>'object' then raise exception 'INVALID_DEBT'; end if;
    if (select count(*) from jsonb_object_keys(p_open))<>4 then raise exception 'INVALID_DEBT'; end if;
    foreach v_key in array array['credit_nio','credit_usd','debt_nio','debt_usd'] loop
      if jsonb_typeof(p_open->v_key) is distinct from 'number' then raise exception 'INVALID_DEBT'; end if;
      v_n:=(p_open->>v_key)::numeric;
      if v_n<0 or v_n>9999999999.99 or v_n<>round(v_n,2) then raise exception 'INVALID_DEBT'; end if;
    end loop;
  else
    if p_open is not null or p_amount is null or p_amount<=0 or p_amount>99999999 or p_amount<>round(p_amount,2)
      or p_currency is null or p_currency not in ('NIO','USD') then raise exception 'INVALID_DEBT'; end if;
    if p_kind='charge' and (p_method is not null or p_account is not null or p_fx is not null) then raise exception 'INVALID_DEBT'; end if;
    if p_kind='payment' and (p_method is null or p_account is null or p_fx is null) then raise exception 'INVALID_DEBT'; end if;
  end if;
  select * into v_client from public.gym_clients where id=p_client for share;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform pg_advisory_xact_lock(hashtextextended('client-balance:'||coalesce(v_client.profile_id::text,p_client::text),0));
  if v_client.profile_id is not null then
    perform 1 from public.member_balances where member_id=v_client.profile_id for update;
  else
    perform 1 from public.client_debt_balances where client_id=p_client for update;
  end if;
  v_balance:=public.finance_client_balance(p_client); v_before:=v_balance->'balances';
  if p_kind='opening' then
    if v_before<>'null'::jsonb then raise exception 'BALANCE_ALREADY_EXISTS'; end if;
    if v_client.profile_id is not null then
      insert into public.member_balances(member_id,credit_nio,credit_usd,debt_nio,debt_usd)
        values(v_client.profile_id,(p_open->>'credit_nio')::numeric,(p_open->>'credit_usd')::numeric,(p_open->>'debt_nio')::numeric,(p_open->>'debt_usd')::numeric);
    else
      insert into public.client_debt_balances(client_id,credit_nio,credit_usd,debt_nio,debt_usd)
        values(p_client,(p_open->>'credit_nio')::numeric,(p_open->>'credit_usd')::numeric,(p_open->>'debt_nio')::numeric,(p_open->>'debt_usd')::numeric);
    end if;
  else
    if v_before='null'::jsonb then raise exception 'BALANCE_NOT_INITIALIZED'; end if;
    foreach v_key in array array['credit_nio','credit_usd','debt_nio','debt_usd'] loop
      v_n:=(v_before->>v_key)::numeric;
      if v_n is null or v_n<0 or v_n>9999999999.99 then raise exception 'INVALID_DEBT'; end if;
    end loop;
    v_key:=case when p_currency='NIO' then 'debt_nio' else 'debt_usd' end;
    v_debt:=(v_before->>v_key)::numeric;
    if v_debt is null or v_debt<0 then raise exception 'INVALID_DEBT'; end if;
    if p_kind='payment' and p_amount>v_debt then raise exception 'PAYMENT_EXCEEDS_DEBT'; end if;
    v_next:=v_debt+case when p_kind='charge' then p_amount else -p_amount end;
    if v_next>9999999999.99 then raise exception 'INVALID_DEBT'; end if;
    if p_kind='payment' then
      -- Reutiliza el escritor atómico revisado; la clasificación final se guarda antes del commit.
      v_tx:=public.finance_record_movement(p_request,'service_income',p_client,p_amount,p_currency,p_method,p_account,p_concept,p_fx,null);
      update public.finance_entries set payload=jsonb_set(payload,'{kind}','"debt_payment"'::jsonb),
        receipt=receipt||jsonb_build_object('kind','debt_payment','debtBefore',v_debt,'debtAfter',v_next)
        where transaction_id=v_tx;
      update public.client_events set details=details||jsonb_build_object('kind','debt_payment')
        where client_id=p_client and details->>'transaction_id'=v_tx::text;
    end if;
    if v_client.profile_id is not null then
      update public.member_balances set debt_nio=case when p_currency='NIO' then v_next else debt_nio end,
        debt_usd=case when p_currency='USD' then v_next else debt_usd end,updated_at=v_at where member_id=v_client.profile_id;
    else
      update public.client_debt_balances set debt_nio=case when p_currency='NIO' then v_next else debt_nio end,
        debt_usd=case when p_currency='USD' then v_next else debt_usd end,updated_at=v_at where client_id=p_client;
    end if;
  end if;
  v_after:=public.finance_client_balance(p_client)->'balances';
  v_receipt:=jsonb_build_object('id',v_id,'reference','SD-'||v_id::text,'requestId',p_request,'kind',p_kind,
    'clientId',p_client,'clientName',v_client.full_name,'actorId',v_actor,'actorName',v_actor_name,
    'occurredAt',v_at,'concept',trim(p_concept),'currency',p_currency,'amount',p_amount,
    'before',v_before,'after',v_after,'transactionId',v_tx);
  insert into public.client_debt_entries(id,request_id,client_id,actor_id,transaction_id,payload,receipt,created_at)
    values(v_id,p_request,p_client,v_actor,v_tx,v_payload,v_receipt,v_at);
  if p_kind<>'payment' then
    insert into public.client_events(client_id,action,details,actor_id)
      values(p_client,'debt_'||p_kind,jsonb_build_object('reference',v_id,'concept',trim(p_concept)),v_actor);
  end if;
  return v_receipt;
end $$;
revoke all on function public.finance_debt_record(uuid,text,uuid,numeric,text,text,text,text,numeric,jsonb) from public,anon,authenticated;
grant execute on function public.finance_debt_record(uuid,text,uuid,numeric,text,text,text,text,numeric,jsonb) to authenticated;

-- 10) Detalle de la ficha: canOpen para admin o superadmin.
create or replace function public.finance_debt_detail_before_cash(p_client uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v jsonb; v_role text;
begin
  v:=public.finance_client_balance(p_client);
  select role::text into v_role from public.profiles where id=auth.uid();
  return v||jsonb_build_object('clientName',(select full_name from public.gym_clients where id=p_client),'protocol','debt-v1','writesEnabled',public.finance_debt_ready(),'canOpen',v_role in ('admin','superadmin'),
    'entries',coalesce((select jsonb_agg(receipt order by created_at desc,id) from(
      select receipt,created_at,id from public.client_debt_entries where client_id=p_client order by created_at desc,id limit 50
    )e),'[]'::jsonb));
end $$;
revoke all on function public.finance_debt_detail_before_cash(uuid) from public,anon,authenticated;
grant execute on function public.finance_debt_detail_before_cash(uuid) to authenticated;

-- 11) Fichas de clientes de las cuentas que ya eran superadmin al aplicar.
update public.gym_clients g
   set status = 'cancelled', updated_at = now()
  from public.profiles p
 where p.id = g.profile_id
   and p.role::text = 'superadmin'
   and g.status <> 'cancelled';

notify pgrst, 'reload schema';
commit;
