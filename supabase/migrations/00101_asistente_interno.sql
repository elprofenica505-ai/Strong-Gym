-- 00101 · Asistente ARM: canal interno de conversación («empleado virtual»).
--
-- Adaptado de la referencia del proyecto derivado, RECREADO para este repo:
-- numeración propia, sin dependencias ajenas y con base de conocimiento
-- editable desde el panel (la referencia la tenía en código).
--
-- Canales (interruptores en arm_channels):
--   · 'interno'  → burbuja de chat en la web pública. NACE APAGADO: el dueño
--                  lo enciende desde el panel cuando quiera.
--   · 'whatsapp' / 'correo' → apagados, reservados (candado natural: sólo se
--                  activan tras la firma con Meta).
-- Nada de esto envía mensajes hacia afuera: sólo conversa con quien escribe
-- primero y deja el recado en la bandeja del panel.
--
-- Seguridad:
--   · Escritura SÓLO por RPC security definer (nadie inserta directo, ni el
--     personal: responde por arm_responder_staff).
--   · Lectura por RLS: personal (crm_is_staff + MFA) ve la bandeja; un socio
--     únicamente su hilo; el visitante anónimo sólo por RPC con su token
--     (uuid inadivinable, sin enumeración).
--   · Canal apagado = GET devuelve enabled:false y el POST de mensajes
--     responde CANAL_APAGADO.
--   · Conocimiento/ajustes se leen por RPC anónimo (el bot) y se editan sólo
--     con rol admin (is_admin + MFA).
--   · Sin PII en el endpoint público: sólo mensajes y contacto de SU hilo.
--   · Nunca inventa precios ni horarios: responde del conocimiento
--     configurado o del texto de reserva («el equipo confirmará»).
--
-- Reversión:
--   drop function public.arm_hilo_visitante(uuid,text);
--   drop function public.arm_enviar_visitante(uuid,text);
--   drop function public.arm_responder_asistente(uuid,text);
--   drop function public.arm_historial(uuid,integer);
--   drop function public.arm_marcar_leida_visitante(uuid);
--   drop function public.arm_marcar_leida_staff(uuid);
--   drop function public.arm_anotar_contacto(uuid,text,text);
--   drop function public.arm_vincular_contacto(uuid,text,text,text);
--   drop function public.arm_responder_staff(uuid,text);
--   drop function public.arm_cerrar_hilo(uuid,boolean);
--   drop function public.arm_set_channel(boolean,text);
--   drop function public.arm_save_knowledge(uuid,text,text,text,boolean,integer);
--   drop function public.arm_delete_knowledge(uuid);
--   drop function public.arm_save_settings(text,text,text,text,text,text,text);
--   drop function public.arm_conocimiento();
--   drop function public.arm_ajustes();
--   drop table public.arm_messages; drop table public.arm_threads;
--   drop table public.arm_knowledge; drop table public.arm_settings;
--   drop table public.arm_channels;

begin;
set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.embudo_leads') is null
     or to_regprocedure('public.embudo_guardar_lead(text,text,text,text,text,text)') is null
     or to_regprocedure('public.crm_is_staff()') is null
     or to_regprocedure('public.is_admin()') is null
     or to_regprocedure('public.rate_limit_hit(text,text,integer,integer)') is null
     or to_regclass('public.gym_clients') is null then
    raise exception 'ARM_00101_PREREQUISITE_MISSING';
  end if;
end $$;

-- ------------------------------------------------------------ 1. canales
create table if not exists public.arm_channels (
  channel    text primary key check (channel in ('interno', 'whatsapp', 'correo')),
  enabled    boolean not null default false,
  note       text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.arm_channels (channel, enabled, note) values
  ('interno',  false, 'Burbuja de chat en la web. Se enciende desde el panel.'),
  ('whatsapp', false, 'Se activa tras la firma, con la Meta Business del gimnasio.'),
  ('correo',   false, 'Canal reservado para una fase futura.')
on conflict (channel) do nothing;

-- ------------------------------------------------------------ 2. hilos
create table if not exists public.arm_threads (
  id              uuid primary key default gen_random_uuid(),
  channel         text not null default 'interno' references public.arm_channels (channel),
  locale          text not null default 'es' check (locale in ('es', 'en')),
  status          text not null default 'abierta' check (status in ('abierta', 'cerrada')),
  visitor_token   uuid,
  user_id         uuid,
  full_name       text,
  phone           text,
  email           text,
  lead_id         uuid references public.embudo_leads (id) on delete set null,
  client_id       uuid references public.gym_clients (id) on delete set null,
  staff_unread    integer not null default 0,
  visitor_unread  integer not null default 0,
  last_message    text,
  last_message_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint arm_threads_participante
    check (visitor_token is not null or user_id is not null)
);

create index if not exists arm_threads_bandeja_idx
  on public.arm_threads (status, last_message_at desc nulls last);
create index if not exists arm_threads_token_idx
  on public.arm_threads (visitor_token) where visitor_token is not null;
create index if not exists arm_threads_user_idx
  on public.arm_threads (user_id) where user_id is not null;

-- ------------------------------------------------------------ 3. mensajes
create table if not exists public.arm_messages (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.arm_threads (id) on delete cascade,
  role       text not null check (role in ('visitante', 'asistente', 'staff')),
  text       text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists arm_messages_hilo_idx
  on public.arm_messages (thread_id, created_at);

-- ------------------------------------------- 4. conocimiento y ajustes
create table if not exists public.arm_knowledge (
  id         uuid primary key default gen_random_uuid(),
  locale     text not null default 'es' check (locale in ('es', 'en')),
  question   text not null check (char_length(question) between 2 and 200),
  keywords   text not null default '',
  answer     text not null check (char_length(answer) between 2 and 2000),
  enabled    boolean not null default true,
  sort       integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists arm_knowledge_busqueda_idx
  on public.arm_knowledge (locale, enabled, sort);

create table if not exists public.arm_settings (
  id            boolean primary key default true check (id),
  assistant_name text not null default 'ARM',
  welcome_es    text not null default '¡Hola! Soy el asistente de Strong Fitness Gym. ¿En qué te puedo ayudar?',
  welcome_en    text not null default 'Hi! I am the Strong Fitness Gym assistant. How can I help?',
  fallback_es   text not null default 'Eso te lo confirma el equipo por WhatsApp — no quiero darte datos imprecisos.',
  fallback_en   text not null default 'The team will confirm that on WhatsApp — I would rather not give you wrong details.',
  hours_es      text not null default 'Abrimos 6 días por semana; de lunes a viernes desde las 06:00. El horario exacto del día te lo confirma el equipo por WhatsApp.',
  hours_en      text not null default 'We open 6 days a week; Monday to Friday from 6:00 AM. The team confirms the exact daily schedule on WhatsApp.',
  updated_at    timestamptz not null default now()
);

insert into public.arm_settings (id) values (true) on conflict (id) do nothing;

-- Semilla de conocimiento real del sitio (sin precios inventados):
insert into public.arm_knowledge (locale, question, keywords, answer, sort) values
  ('es', '¿Dónde están?', 'donde ubicacion direccion mapa kilometro', 'Estamos en el km 28½ de la Carretera Vieja a León, en Los Cedros, Villa El Carmen.', 10),
  ('es', '¿Qué clases tienen?', 'clases boxeo zumba bailoterapia pesas gimnasio', 'Boxeo (9 clases por semana), bailoterapia, Zumba y pesas libres con máquinas modernas.', 20),
  ('es', '¿Venden suplementos?', 'suplementos proteina creatina tienda ropa', 'Sí: proteína whey, creatina, pre-entreno, aminoácidos, ganador de masa y ropa deportiva. Precios y disponibilidad por WhatsApp.', 30),
  ('es', '¿La primera clase es gratis?', 'gratis prueba clase prueba', 'Tu primera clase es gratis: completá el formulario de la portada y te confirmamos tu lugar por WhatsApp.', 40),
  ('es', '¿A qué hora abren?', 'horario abren hora abre', 'Abrimos 6 días por semana; de lunes a viernes desde las 06:00. El horario exacto del día te lo confirma el equipo por WhatsApp.', 50),
  ('en', 'Where are you?', 'where location address map', 'We are at km 28½ of the Old Road to León, in Los Cedros, Villa El Carmen.', 10),
  ('en', 'What classes do you have?', 'classes boxing zumba dance weights gym', 'Boxing (9 classes per week), dance cardio, Zumba and free weights with modern machines.', 20),
  ('en', 'Do you sell supplements?', 'supplements protein shop clothes', 'Yes: whey protein, creatine, pre-workout, amino acids, mass gainer and sportswear. Prices and availability on WhatsApp.', 30),
  ('en', 'Is the first class free?', 'free trial class', 'Your first class is free: fill in the homepage form and we confirm your spot on WhatsApp.', 40),
  ('en', 'What are your opening hours?', 'hours open schedule', 'We open 6 days a week; Monday to Friday from 6:00 AM. The team confirms the exact daily schedule on WhatsApp.', 50)
on conflict do nothing;

-- ------------------------------------------------------------ 5. RLS
alter table public.arm_channels  enable row level security;
alter table public.arm_threads   enable row level security;
alter table public.arm_messages  enable row level security;
alter table public.arm_knowledge enable row level security;
alter table public.arm_settings  enable row level security;

-- Canal: el interruptor es público (el widget decide si aparece); el cambio
-- es sólo para administración.
drop policy if exists arm_channels_leer on public.arm_channels;
create policy arm_channels_leer on public.arm_channels
  for select using (true);
drop policy if exists arm_channels_admin on public.arm_channels;
create policy arm_channels_admin on public.arm_channels
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Bandeja: el personal ve todo; un socio sólo su hilo.
drop policy if exists arm_threads_personal_leer on public.arm_threads;
create policy arm_threads_personal_leer on public.arm_threads
  for select to authenticated
  using (public.crm_is_staff() or user_id = auth.uid());

drop policy if exists arm_messages_personal_leer on public.arm_messages;
create policy arm_messages_personal_leer on public.arm_messages
  for select to authenticated
  using (
    public.crm_is_staff()
    or exists (
      select 1 from public.arm_threads t
       where t.id = arm_messages.thread_id and t.user_id = auth.uid()
    )
  );

-- Conocimiento y ajustes: sólo administración lee por tabla (el bot lee por
-- RPC anónimo).
drop policy if exists arm_knowledge_admin on public.arm_knowledge;
create policy arm_knowledge_admin on public.arm_knowledge
  for select to authenticated
  using (public.is_admin());

drop policy if exists arm_settings_admin on public.arm_settings;
create policy arm_settings_admin on public.arm_settings
  for select to authenticated
  using (public.is_admin());

-- Grants (en PGlite no hay defaults de Supabase; en producción son los
-- mismos que ya aplican. La RLS es la puerta de verdad).
grant select on public.arm_channels to anon, authenticated;
grant select, update on public.arm_channels to authenticated;
grant select on public.arm_threads, public.arm_messages to authenticated;
grant select on public.arm_knowledge, public.arm_settings to authenticated;

-- ------------------------------------------------------------ 6. RPC visitante
create or replace function public.arm_hilo_visitante(p_token uuid, p_locale text default 'es')
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid   uuid := auth.uid();
  v_id    uuid;
  v_locale text := case when p_locale in ('es','en') then p_locale else 'es' end;
begin
  if p_token is null then raise exception 'TOKEN_INVALIDO'; end if;
  if not exists (select 1 from public.arm_channels where channel = 'interno' and enabled) then
    raise exception 'CANAL_APAGADO';
  end if;

  if v_uid is not null then
    update public.arm_threads
       set user_id = v_uid, updated_at = now()
     where visitor_token = p_token
       and user_id is null
       and not exists (select 1 from public.arm_threads t2 where t2.user_id = v_uid);

    select id into v_id
      from public.arm_threads
     where user_id = v_uid
     order by created_at
     limit 1;
    if v_id is null then
      insert into public.arm_threads (channel, locale, visitor_token, user_id)
      values ('interno', v_locale, p_token, v_uid)
      returning id into v_id;
    end if;
    return v_id;
  end if;

  select id into v_id
    from public.arm_threads
   where visitor_token = p_token and user_id is null
   order by created_at
   limit 1;
  if v_id is null then
    insert into public.arm_threads (channel, locale, visitor_token)
    values ('interno', v_locale, p_token)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.arm_enviar_visitante(p_token uuid, p_text text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_thread uuid;
  v_msg    uuid;
  v_texto  text := trim(coalesce(p_text, ''));
begin
  if char_length(v_texto) < 1 or char_length(v_texto) > 1000 then
    raise exception 'MENSAJE_INVALIDO';
  end if;
  -- Freno por token: aunque alguien llame al RPC directo, no puede martillar.
  if (select coalesce(
        (public.rate_limit_hit('arm_msg', md5(p_token::text), 30, 3600) ->> 'allowed')::boolean,
        false)) is not true then
    raise exception 'RATE_LIMIT';
  end if;

  select public.arm_hilo_visitante(p_token) into v_thread;

  insert into public.arm_messages (thread_id, role, text)
  values (v_thread, 'visitante', v_texto)
  returning id into v_msg;

  update public.arm_threads
     set last_message = left(v_texto, 160),
         last_message_at = now(),
         staff_unread = staff_unread + 1,
         status = 'abierta',
         updated_at = now()
   where id = v_thread;

  return v_msg;
end;
$$;

create or replace function public.arm_responder_asistente(p_token uuid, p_text text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_thread public.arm_threads;
  v_texto  text := trim(coalesce(p_text, ''));
begin
  if char_length(v_texto) < 1 or char_length(v_texto) > 1000 then
    raise exception 'MENSAJE_INVALIDO';
  end if;
  if not exists (select 1 from public.arm_channels where channel = 'interno' and enabled) then
    raise exception 'CANAL_APAGADO';
  end if;
  select * into v_thread
    from public.arm_threads
   where visitor_token = p_token
   order by created_at
   limit 1;
  if not found then raise exception 'HILO_NO_ENCONTRADO'; end if;
  if v_thread.user_id is not null then return; end if; -- al socio lo atiende el personal

  insert into public.arm_messages (thread_id, role, text)
  values (v_thread.id, 'asistente', left(v_texto, 1000));

  update public.arm_threads
     set last_message = left(v_texto, 160),
         last_message_at = now(),
         visitor_unread = visitor_unread + 1,
         updated_at = now()
   where id = v_thread.id;
end;
$$;

create or replace function public.arm_historial(p_token uuid, p_limite integer default 200)
returns jsonb
language sql security definer set search_path = public, pg_temp as $$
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
  order by t.created_at
  limit 1;
$$;

create or replace function public.arm_marcar_leida_visitante(p_token uuid)
returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.arm_threads
     set visitor_unread = 0, updated_at = now()
   where visitor_token = p_token
      or (auth.uid() is not null and user_id = auth.uid());
$$;

create or replace function public.arm_anotar_contacto(
  p_token uuid, p_full_name text, p_phone text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_nombre text := nullif(trim(coalesce(p_full_name, '')), '');
  v_phone  text := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');
begin
  if v_phone is not null and char_length(v_phone) < 6 then v_phone := null; end if;
  if v_nombre is null and v_phone is null then return; end if;
  update public.arm_threads
     set full_name = coalesce(v_nombre, full_name),
         phone = coalesce(v_phone, phone),
         updated_at = now()
   where visitor_token = p_token and user_id is null;
end;
$$;

-- Captura completa: anónimo → lead (idempotente por teléfono, source
-- 'asistente'); socio → se enlaza su ficha si el teléfono coincide.
create or replace function public.arm_vincular_contacto(
  p_token uuid, p_full_name text, p_phone text, p_email text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_thread public.arm_threads;
  v_phone  text;
  v_nombre text;
  v_lead   uuid;
  v_client uuid;
begin
  select * into v_thread
    from public.arm_threads
   where visitor_token = p_token or (auth.uid() is not null and user_id = auth.uid())
   order by created_at
   limit 1;
  if not found then raise exception 'HILO_NO_ENCONTRADO'; end if;

  v_nombre := nullif(trim(coalesce(p_full_name, '')), '');
  v_phone  := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if v_nombre is null or char_length(v_nombre) < 2 or char_length(v_phone) < 6 then
    raise exception 'CONTACTO_INVALIDO';
  end if;

  update public.arm_threads
     set full_name = v_nombre, phone = v_phone, updated_at = now()
   where id = v_thread.id;

  if v_thread.user_id is null then
    v_lead := public.embudo_guardar_lead(v_nombre, v_phone, p_email, 'asistente', 'Asistente web', v_thread.locale);
    update public.arm_threads set lead_id = v_lead where id = v_thread.id;
  else
    select id into v_client
      from public.gym_clients
     where phone = v_phone
     order by created_at
     limit 1;
    if v_client is not null then
      update public.arm_threads set client_id = v_client where id = v_thread.id;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'lead_id', v_lead, 'client_id', v_client);
end;
$$;

-- ------------------------------------------------------------ 7. RPC personal
create or replace function public.arm_responder_staff(p_thread_id uuid, p_text text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_texto text := trim(coalesce(p_text, ''));
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if char_length(v_texto) < 1 or char_length(v_texto) > 1000 then
    raise exception 'MENSAJE_INVALIDO';
  end if;
  if not exists (select 1 from public.arm_threads where id = p_thread_id) then
    raise exception 'HILO_NO_ENCONTRADO';
  end if;

  insert into public.arm_messages (thread_id, role, text)
  values (p_thread_id, 'staff', v_texto);

  update public.arm_threads
     set last_message = left(v_texto, 160),
         last_message_at = now(),
         visitor_unread = visitor_unread + 1,
         staff_unread = 0,
         status = 'abierta',
         updated_at = now()
   where id = p_thread_id;
end;
$$;

create or replace function public.arm_cerrar_hilo(p_thread_id uuid, p_abierto boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if not exists (select 1 from public.arm_threads where id = p_thread_id) then
    raise exception 'HILO_NO_ENCONTRADO';
  end if;
  update public.arm_threads
     set status = case when p_abierto then 'abierta' else 'cerrada' end,
         updated_at = now()
   where id = p_thread_id;
end;
$$;

create or replace function public.arm_marcar_leida_staff(p_thread_id uuid)
returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.arm_threads
     set staff_unread = 0, updated_at = now()
   where id = p_thread_id
     and public.crm_is_staff();
$$;

-- ------------------------------------------- 8. RPC de configuración (admin)
create or replace function public.arm_set_channel(p_enabled boolean, p_note text default '')
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  update public.arm_channels
     set enabled = coalesce(p_enabled, enabled),
         note = left(coalesce(p_note, note), 300),
         updated_at = now()
   where channel = 'interno';
end;
$$;

create or replace function public.arm_save_knowledge(
  p_id uuid, p_locale text, p_question text, p_keywords text,
  p_answer text, p_enabled boolean, p_sort integer
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := p_id;
  v_locale text := case when p_locale in ('es','en') then p_locale else 'es' end;
  v_question text := nullif(trim(coalesce(p_question, '')), '');
  v_answer text := nullif(trim(coalesce(p_answer, '')), '');
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if v_question is null or char_length(v_question) < 2 or char_length(v_question) > 200
     or v_answer is null or char_length(v_answer) < 2 or char_length(v_answer) > 2000 then
    raise exception 'CONOCIMIENTO_INVALIDO';
  end if;

  if v_id is null then
    insert into public.arm_knowledge (locale, question, keywords, answer, enabled, sort)
    values (v_locale, v_question, left(coalesce(p_keywords, ''), 400), v_answer,
            coalesce(p_enabled, true), coalesce(p_sort, 0))
    returning id into v_id;
  else
    update public.arm_knowledge
       set locale = v_locale,
           question = v_question,
           keywords = left(coalesce(p_keywords, keywords), 400),
           answer = v_answer,
           enabled = coalesce(p_enabled, enabled),
           sort = coalesce(p_sort, sort),
           updated_at = now()
     where id = v_id;
    if not found then raise exception 'CONOCIMIENTO_NO_ENCONTRADO'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.arm_delete_knowledge(p_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  delete from public.arm_knowledge where id = p_id;
end;
$$;

create or replace function public.arm_save_settings(
  p_assistant_name text, p_welcome_es text, p_welcome_en text,
  p_fallback_es text, p_fallback_en text, p_hours_es text, p_hours_en text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  update public.arm_settings
     set assistant_name = coalesce(left(nullif(trim(p_assistant_name), ''), 60), assistant_name),
         welcome_es = coalesce(left(nullif(trim(p_welcome_es), ''), 500), welcome_es),
         welcome_en = coalesce(left(nullif(trim(p_welcome_en), ''), 500), welcome_en),
         fallback_es = coalesce(left(nullif(trim(p_fallback_es), ''), 500), fallback_es),
         fallback_en = coalesce(left(nullif(trim(p_fallback_en), ''), 500), fallback_en),
         hours_es = coalesce(left(nullif(trim(p_hours_es), ''), 500), hours_es),
         hours_en = coalesce(left(nullif(trim(p_hours_en), ''), 500), hours_en),
         updated_at = now()
   where id = true;
end;
$$;

-- Lecturas del bot (anónimas, sin exponer tablas):
create or replace function public.arm_conocimiento(p_locale text default 'es')
returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', id, 'question', question, 'keywords', keywords,
      'answer', answer, 'sort', sort
    ) order by sort, updated_at
  ), '[]'::jsonb)
  from public.arm_knowledge
  where enabled
    and locale = case when p_locale in ('es','en') then p_locale else 'es' end;
$$;

create or replace function public.arm_ajustes()
returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'assistant_name', assistant_name,
    'welcome_es', welcome_es, 'welcome_en', welcome_en,
    'fallback_es', fallback_es, 'fallback_en', fallback_en,
    'hours_es', hours_es, 'hours_en', hours_en
  )
  from public.arm_settings
  where id = true;
$$;

-- ------------------------------------------------------------ 9. Grants
revoke all on function public.arm_hilo_visitante(uuid,text) from public, authenticated;
revoke all on function public.arm_enviar_visitante(uuid,text) from public, authenticated;
revoke all on function public.arm_responder_asistente(uuid,text) from public, authenticated;
revoke all on function public.arm_historial(uuid,integer) from public, authenticated;
revoke all on function public.arm_marcar_leida_visitante(uuid) from public, authenticated;
revoke all on function public.arm_anotar_contacto(uuid,text,text) from public, authenticated;
revoke all on function public.arm_vincular_contacto(uuid,text,text,text) from public, authenticated;
revoke all on function public.arm_conocimiento(text) from public, authenticated;
revoke all on function public.arm_ajustes() from public, authenticated;

grant execute on function public.arm_hilo_visitante(uuid,text) to anon, authenticated;
grant execute on function public.arm_enviar_visitante(uuid,text) to anon, authenticated;
grant execute on function public.arm_responder_asistente(uuid,text) to anon, authenticated;
grant execute on function public.arm_historial(uuid,integer) to anon, authenticated;
grant execute on function public.arm_marcar_leida_visitante(uuid) to anon, authenticated;
grant execute on function public.arm_anotar_contacto(uuid,text,text) to anon, authenticated;
grant execute on function public.arm_vincular_contacto(uuid,text,text,text) to anon, authenticated;
grant execute on function public.arm_conocimiento(text) to anon, authenticated;
grant execute on function public.arm_ajustes() to anon, authenticated;

revoke all on function public.arm_responder_staff(uuid,text) from public, anon;
revoke all on function public.arm_cerrar_hilo(uuid,boolean) from public, anon;
revoke all on function public.arm_marcar_leida_staff(uuid) from public, anon;
revoke all on function public.arm_set_channel(boolean,text) from public, anon;
revoke all on function public.arm_save_knowledge(uuid,text,text,text,text,boolean,integer) from public, anon;
revoke all on function public.arm_delete_knowledge(uuid) from public, anon;
revoke all on function public.arm_save_settings(text,text,text,text,text,text,text) from public, anon;

grant execute on function public.arm_responder_staff(uuid,text) to authenticated;
grant execute on function public.arm_cerrar_hilo(uuid,boolean) to authenticated;
grant execute on function public.arm_marcar_leida_staff(uuid) to authenticated;
grant execute on function public.arm_set_channel(boolean,text) to authenticated;
grant execute on function public.arm_save_knowledge(uuid,text,text,text,text,boolean,integer) to authenticated;
grant execute on function public.arm_delete_knowledge(uuid) to authenticated;
grant execute on function public.arm_save_settings(text,text,text,text,text,text,text) to authenticated;

notify pgrst, 'reload schema';

commit;
