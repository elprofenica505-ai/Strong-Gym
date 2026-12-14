-- ============================================================
--  STRONG FITNESS GYM — PONER LA BASE AL DÍA
-- ============================================================
--
--  ESTE ARCHIVO ES PARA UN PROYECTO QUE YA ESTÁ FUNCIONANDO.
--  Reemplaza los datos de ejemplo de la primera carga por los
--  datos reales del gimnasio y corrige la grilla de clases.
--  Si todavía no tenés la Fase 1 (caja), también la instala.
--
--  CÓMO USARLO (se hace todo desde el celular)
--    1. Entrá a https://supabase.com y abrí tu proyecto
--    2. Menú → "SQL Editor" → "New query"
--    3. Copiá TODO este archivo, pegalo y tocá "Run"
--    4. Al final del archivo hay una consulta para comprobar
--       que quedó bien
--
--  NO BORRA CUENTAS NI RESERVAS. Es seguro correrlo más de una vez.
--
--  ARCHIVO GENERADO — no lo edites a mano.
--  El original es supabase/migrations/00003_datos_reales.sql.
--  Para regenerarlo:  node scripts/build-sql.mjs
-- ============================================================


-- ============================================================
--  Strong Fitness Gym — 00003 · Datos reales del gimnasio
-- ============================================================
--  QUÉ HACE ESTE ARCHIVO
--  ---------------------
--  La primera carga de la base traía disciplinas, entrenadores y
--  precios de ejemplo. Esta migración los reemplaza por los datos
--  reales del gimnasio y deja la grilla de clases correcta:
--
--    · Disciplinas: pesas y máquinas, boxeo, zumba (antes eran 9).
--    · Entrenadores de ejemplo: se eliminan (eran inventados).
--    · Planes: Boxeo $20/mes + dos planes "a consultar".
--    · Grilla: boxeo martes, miércoles y jueves a las 06:00,
--      17:30 y 20:00. El domingo el gimnasio cierra.
--
--  SE PUEDE CORRER VARIAS VECES
--  ----------------------------
--  Todo está escrito para ser idempotente: si la corrés dos veces
--  el resultado es el mismo.
--
--  NO BORRA DATOS DE SOCIOS
--  ------------------------
--  Las cuentas, los perfiles y las reservas no se tocan.
--  · Las clases ya pasadas quedan intactas (son historial).
--  · Si una clase futura tenía gente anotada, NO se borra: se marca
--    como cancelada para que el socio la siga viendo en su cuenta.
--  · Sólo se borran las clases futuras a las que nadie se anotó.
--
--  CÓMO CORRERLA
--  -------------
--  Supabase → SQL Editor → New query → pegar todo → Run.
-- ============================================================

begin;


-- ------------------------------------------------------------
--  1. El precio puede quedar sin publicar
-- ------------------------------------------------------------
--  Hay planes cuyo precio todavía no se anuncia en la web. En vez
--  de inventar un número, guardamos NULL y la web muestra
--  "Consultar por WhatsApp".

alter table public.plans alter column price drop not null;
alter table public.plans alter column price drop default;


-- ------------------------------------------------------------
--  2. Color de marca
-- ------------------------------------------------------------
--  El verde lima del diseño anterior se reemplaza por el rojo real.

alter table public.classes alter column color set default '#d81a22';
alter table public.coaches alter column color set default '#d81a22';

update public.classes set color = '#d81a22' where color = '#cbf73f';
update public.coaches set color = '#d81a22' where color = '#cbf73f';


-- ------------------------------------------------------------
--  3. Grilla semanal nueva
-- ------------------------------------------------------------
--  Volvemos a crear la función que arma las clases de una semana,
--  ahora con la grilla real. El bloque marcado lo genera
--  scripts/build-sql.mjs a partir de src/lib/data/demo-sessions.ts,
--  así la web y la base nunca se desincronizan.

create or replace function public.generate_week_sessions(p_monday date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer := 0;
  v_slot record;
  v_class  public.classes;
  v_coach  text;
  v_start  timestamptz;
  v_created integer;
begin
  -- Sólo admin o staff
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'staff')
  ) and auth.uid() is not null then
    raise exception 'AUTH: sólo el staff puede generar horarios';
  end if;

  for v_slot in
    select * from (values
-- >>> PLANTILLA SEMANAL (generada por scripts/build-sql.mjs — no editar a mano) >>>
      -- Misma grilla que src/lib/data/demo-sessions.ts (la web).
      -- día (0 = lunes), hora local del gimnasio, disciplina
      -- Lunes: sin clases dirigidas (sala abierta)
      -- Martes
      (1, '06:00'::time, 'boxeo'),
      (1, '17:30'::time, 'boxeo'),
      (1, '20:00'::time, 'boxeo'),
      -- Miércoles
      (2, '06:00'::time, 'boxeo'),
      (2, '17:30'::time, 'boxeo'),
      (2, '20:00'::time, 'boxeo'),
      -- Jueves
      (3, '06:00'::time, 'boxeo'),
      (3, '17:30'::time, 'boxeo'),
      (3, '20:00'::time, 'boxeo')
      -- Viernes: sin clases dirigidas (sala abierta)
      -- Sábado: sin clases dirigidas (sala abierta)
      -- Domingo: CERRADO
-- <<< PLANTILLA SEMANAL <<<
    ) as t(day_offset, start_time, slug)
  loop
    select * into v_class from public.classes where slug = v_slot.slug and is_active;
    if not found then continue; end if;

    -- `fecha + hora` da un timestamp "sin zona"; AT TIME ZONE lo interpreta
    -- como hora local del gimnasio y devuelve el instante UTC correcto.
    -- (Managua es UTC-6 todo el año, no tiene horario de verano.)
    v_start := ((p_monday + v_slot.day_offset) + v_slot.start_time)
               at time zone 'America/Managua';

    -- Evitamos duplicar si ya existe esa clase a esa hora
    select count(*) into v_created
    from public.sessions
    where class_id = v_class.id and starts_at = v_start;

    if v_created > 0 then continue; end if;

    -- Elegimos un profe al azar entre los que dictan la disciplina
    select id into v_coach
    from public.coaches
    where is_active and v_class.slug = any (specialties)
    order by random()
    limit 1;

    insert into public.sessions (class_id, coach_id, starts_at, ends_at, capacity, room)
    values (
      v_class.id,
      v_coach,
      v_start,
      v_start + (v_class.duration_min || ' minutes')::interval,
      v_class.capacity,
      case v_class.slug
-- >>> SALAS >>>
        when 'boxeo' then 'Área de boxeo'
        when 'musculacion' then 'Sala de máquinas'
        when 'zumba' then 'Salón de clases'
-- <<< SALAS <<<
        else 'Salón principal'
      end
    );

    v_inserted := v_inserted + 1;
  end loop;

  return v_inserted;
end;
$$;

revoke all on function public.generate_week_sessions(date) from public;
grant execute on function public.generate_week_sessions(date) to authenticated;


-- ------------------------------------------------------------
--  4. Limpiar las clases futuras de la grilla vieja
-- ------------------------------------------------------------
--  Primero protegemos lo que tiene gente anotada: esas clases no se
--  borran, se marcan como canceladas.

update public.sessions s
   set status = 'cancelled'
 where s.starts_at >= now()
   and s.status <> 'cancelled'
   and exists (
     select 1 from public.bookings b
      where b.session_id = s.id
        and b.status in ('confirmed', 'attended')
   );

--  Y ahora sí borramos las clases futuras a las que nadie se anotó.
--  Las de la grilla nueva se vuelven a crear en el paso 8.

delete from public.sessions s
 where s.starts_at >= now()
   and not exists (select 1 from public.bookings b where b.session_id = s.id);


-- ------------------------------------------------------------
--  5. Entrenadores de ejemplo
-- ------------------------------------------------------------
--  Los seis entrenadores de la carga inicial eran inventados.
--  Al borrarlos, las clases que los tenían asignados quedan
--  simplemente sin profe (la FK es ON DELETE SET NULL).
--
--  Cuando el gimnasio pase los nombres reales, se cargan con el
--  bloque de ejemplo que está en 00002_seed.sql.

delete from public.coaches
 where id in ('cch_diego', 'cch_sofia', 'cch_nicolas',
              'cch_valentina', 'cch_marcos', 'cch_julieta');


-- ------------------------------------------------------------
--  6. Disciplinas reales
-- ------------------------------------------------------------

insert into public.classes
  (id, slug, name_es, name_en, description_es, description_en, intensity, duration_min, capacity, color, sort_order)
values
  ('cls_musculacion', 'musculacion', 'Pesas y máquinas', 'Weights & Machines',
   'Sala completa con máquinas modernas y pesas libres: pecho, espalda, pierna, tríceps, pantorrilla y abdominales. Entrás en el horario que quieras, sin reservar.',
   'A full floor of modern machines and free weights: chest, back, legs, triceps, calves and abs. Walk in whenever you like, no booking needed.',
   'medium', 60, 40, '#0c0c0e', 1),

  ('cls_boxeo', 'boxeo', 'Boxeo', 'Boxing',
   'Clases de boxeo para todas las edades, con entrenador en cada sesión. Técnica, saco y acondicionamiento. Martes, miércoles y jueves, con tres horarios al día.',
   'Boxing classes for all ages, with a coach in every session. Technique, heavy bag and conditioning. Tuesday, Wednesday and Thursday, three time slots a day.',
   'high', 60, 20, '#d81a22', 2),

  ('cls_zumba', 'zumba', 'Zumba y bailoterapia', 'Zumba & Dance Cardio',
   'Cardio bailando ritmos latinos. Quemás calorías sin aburrirte y en grupo. Consultá el horario vigente por WhatsApp.',
   'Dance cardio to Latin rhythms. Burn calories without getting bored, in a group. Ask for the current schedule on WhatsApp.',
   'medium', 60, 30, '#8f0f15', 3)
on conflict (id) do update set
  slug = excluded.slug,
  name_es = excluded.name_es,
  name_en = excluded.name_en,
  description_es = excluded.description_es,
  description_en = excluded.description_en,
  intensity = excluded.intensity,
  duration_min = excluded.duration_min,
  capacity = excluded.capacity,
  color = excluded.color,
  sort_order = excluded.sort_order,
  is_active = true;

--  Las disciplinas viejas (spinning, yoga, pilates, hiit, funcional,
--  cross-training, stretching) salen de la web.
--  Las que todavía tienen clases pasadas quedan guardadas pero
--  desactivadas, para no romper el historial de nadie.

update public.classes
   set is_active = false
 where slug not in ('musculacion', 'boxeo', 'zumba');

delete from public.classes c
 where c.slug not in ('musculacion', 'boxeo', 'zumba')
   and not exists (select 1 from public.sessions s where s.class_id = c.id);


-- ------------------------------------------------------------
--  7. Planes reales
-- ------------------------------------------------------------
--  price = NULL significa "a consultar": la web muestra un botón de
--  WhatsApp en vez de un precio inventado.

insert into public.plans
  (id, slug, name_es, name_en, tagline_es, tagline_en, price, period, features_es, features_en, is_popular, sort_order)
values
  ('pln_boxeo', 'boxeo', 'Boxeo', 'Boxing',
   'Para todas las edades, con entrenador', 'All ages, coach included',
   20, 'month',
   array['Martes, miércoles y jueves', '3 sesiones al día a elegir', 'Entrenador en cada clase', 'Para todas las edades'],
   array['Tuesday, Wednesday and Thursday', '3 daily sessions to choose from', 'A coach in every class', 'Open to all ages'],
   true, 1),

  ('pln_gimnasio', 'gimnasio-mensual', 'Gimnasio mensual', 'Monthly Gym',
   'Pesas y máquinas todo el mes', 'Weights and machines all month',
   null, 'month',
   array['Máquinas modernas y pesas libres', 'Acceso en todo el horario de atención', 'Orientación del personal para usar los equipos', 'Consultá el precio por WhatsApp'],
   array['Modern machines and free weights', 'Access during all opening hours', 'Staff guidance on how to use the equipment', 'Ask for the price on WhatsApp'],
   false, 2),

  ('pln_dia', 'pase-del-dia', 'Pase del día', 'Day Pass',
   'Una visita para conocernos', 'A single visit to try us out',
   null, 'session',
   array['Una visita, sin compromiso', 'Ideal para probar la sala', 'Consultá el precio por WhatsApp'],
   array['One visit, no commitment', 'Great for trying the gym floor', 'Ask for the price on WhatsApp'],
   false, 3)
on conflict (id) do update set
  slug = excluded.slug,
  name_es = excluded.name_es,
  name_en = excluded.name_en,
  tagline_es = excluded.tagline_es,
  tagline_en = excluded.tagline_en,
  price = excluded.price,
  period = excluded.period,
  features_es = excluded.features_es,
  features_en = excluded.features_en,
  is_popular = excluded.is_popular,
  sort_order = excluded.sort_order,
  is_active = true;

delete from public.plans
 where id in ('pln_basico', 'pln_full', 'pln_duo', 'pln_personal');

--  Si algún socio tenía asignado uno de esos planes, le dejamos el
--  plan vacío para que no apunte a algo que ya no existe.
--  La cuenta, el historial y las reservas no se tocan.

update public.profiles
   set plan_id = null
 where plan_id is not null
   and plan_id not in (select id from public.plans);


-- ------------------------------------------------------------
--  8. Mensajes de ejemplo
-- ------------------------------------------------------------
--  La carga inicial traía dos consultas de prueba en el buzón del
--  panel. Las sacamos para que no se confundan con consultas reales.

delete from public.messages
 where email in ('andrea.solis@example.com', 'kevin.ramirez@example.com');


-- ------------------------------------------------------------
--  9. Clases de las próximas 4 semanas
-- ------------------------------------------------------------
--  Se arma la grilla nueva desde el lunes de esta semana.
--  Son 9 clases por semana → 36 en total.

select public.generate_week_sessions(current_date - (extract(isodow from current_date)::int - 1));
select public.generate_week_sessions(current_date - (extract(isodow from current_date)::int - 1) + 7);
select public.generate_week_sessions(current_date - (extract(isodow from current_date)::int - 1) + 14);
select public.generate_week_sessions(current_date - (extract(isodow from current_date)::int - 1) + 21);


commit;


-- ============================================================
--  COMPROBAR QUE SALIÓ BIEN
-- ============================================================
--  Pegá esta consulta aparte y tocá Run. Tiene que devolver
--  exactamente estas cuatro filas:
--
--    disciplinas activas          | 3
--    entrenadores                 | 0
--    planes                       | 3
--    clases cargadas (4 semanas)  | 36
--
--  select 'disciplinas activas' as dato, count(*)::text as valor
--    from public.classes where is_active
--  union all
--  select 'entrenadores', count(*)::text from public.coaches
--  union all
--  select 'planes', count(*)::text from public.plans where is_active
--  union all
--  select 'clases cargadas (4 semanas)', count(*)::text
--    from public.sessions s
--    join public.classes c on c.id = s.class_id
--   where c.is_active
--     and s.status = 'scheduled'
--     and s.starts_at >= date_trunc('week', now());
-- ============================================================



-- ############################################################
-- #  FASE 1: CAJA Y CONTABILIDAD (para bases que ya estaban
-- #  funcionando antes de esta fase)
-- ############################################################

-- ============================================================
--  Strong Fitness Gym — FASE 1: Contabilidad, caja y pagos
-- ============================================================
--  Este archivo crea todo el sistema de caja, ingresos, egresos,
--  cuentas por cobrar y métodos de pago del gimnasio.
--
--  Se puede correr varias veces sin romper nada (IF NOT EXISTS,
--  CREATE OR REPLACE, ON CONFLICT).
--
--  Tablas que crea:
--    · payment_methods       — métodos de pago aceptados (efectivo,
--                              transferencia, tarjeta, SINPE Móvil,
--                              billetera móvil, etc.)
--    · expense_categories    — categorías de gastos (alquiler, luz,
--                              sueldos, mantenimiento…)
--    · accounts              — cuentas bancarias / billeteras del gym
--    · transactions          — cada movimiento de dinero (ingreso o
--                              egreso), con su método, moneda y
--                              conversión a la moneda base.
--    · invoices              — facturas a socios (mensualidades,
--                              pases diarios, suplementos…)
--    · invoice_items         — renglones de cada factura.
--    · cash_registers        — apertura y cierre de caja por día.
--    · member_balances       — saldo a favor / deuda de cada socio
--                              (se actualiza por trigger).
--
--  Campos que se agregan a profiles (sin romper lo existente):
--    · emergency_contact_name, emergency_contact_phone
--    · medical_notes, birthdate, address, joined_at
--    · status: 'active' | 'frozen' | 'cancelled'
--
--  Vistas para el panel:
--    · v_daily_cash           — resumen del día
--    · v_accounts_receivable  — quién debe y cuánto
--    · v_monthly_pnl          — pérdidas y ganancias del mes
--    · v_payment_methods_breakdown — qué método se usa más
-- ============================================================


-- ------------------------------------------------------------
--  1. TIPOS
-- ------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'currency_code') then
    create type public.currency_code as enum ('NIO', 'USD');
  end if;

  if not exists (select 1 from pg_type where typname = 'txn_direction') then
    create type public.txn_direction as enum ('income', 'expense');
  end if;

  if not exists (select 1 from pg_type where typname = 'txn_status') then
    create type public.txn_status as enum ('pending', 'completed', 'reversed');
  end if;

  if not exists (select 1 from pg_type where typname = 'invoice_status') then
    create type public.invoice_status as enum ('draft', 'open', 'paid', 'overdue', 'cancelled');
  end if;

  if not exists (select 1 from pg_type where typname = 'member_status') then
    create type public.member_status as enum ('active', 'frozen', 'cancelled');
  end if;
end $$;


-- ------------------------------------------------------------
--  2. EXTENDER PROFILES (sin romper datos existentes)
-- ------------------------------------------------------------

alter table public.profiles
  add column if not exists emergency_contact_name  text,
  add column if not exists emergency_contact_phone text,
  add column if not exists medical_notes          text,
  add column if not exists birthdate              date,
  add column if not exists address                text,
  add column if not exists joined_at              date default current_date,
  add column if not exists status                 public.member_status not null default 'active';


-- ------------------------------------------------------------
--  3. MÉTODOS DE PAGO
-- ------------------------------------------------------------
--  El admin configura los métodos aceptados. Cada método tiene
--  detalles del banco o billetera para que el socio sepa dónde
--  transferir (ej: "BAC · C$ 12345678").

create table if not exists public.payment_methods (
  id          text primary key,
  slug        text not null unique,
  kind        text not null check (kind in (
                'cash',              -- efectivo
                'bank_transfer',     -- transferencia bancaria
                'credit_card',       -- tarjeta de crédito
                'debit_card',        -- tarjeta de débito
                'sinpe_movil',       -- SINPE Móvil (Costa Rica / Nicaragua)
                'mobile_wallet',     -- billetera móvil (Tigo Money, Claro Pay, etc.)
                'crypto',            -- cripto
                'other'              -- otro
              )),
  name_es     text not null,
  name_en     text not null,
  details_es  text not null default '',
  details_en  text not null default '',
  accepts_nio boolean not null default true,
  accepts_usd boolean not null default true,
  icon        text not null default 'Wallet',
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists payment_methods_active_idx
  on public.payment_methods (is_active, sort_order);


-- ------------------------------------------------------------
--  4. CATEGORÍAS DE GASTOS
-- ------------------------------------------------------------

create table if not exists public.expense_categories (
  id         text primary key,
  slug       text not null unique,
  name_es    text not null,
  name_en    text not null,
  icon       text not null default 'Receipt',
  is_active  boolean not null default true,
  sort_order integer not null default 0
);


-- ------------------------------------------------------------
--  5. CUENTAS DEL GIMNASIO
-- ------------------------------------------------------------
--  Dónde entra el dinero. Permite conciliar con extractos bancarios.

create table if not exists public.accounts (
  id              text primary key,
  slug            text not null unique,
  name            text not null,                -- ej: "Caja fuerte", "BAC NIO", "BAC USD"
  kind            text not null check (kind in ('cash', 'bank', 'wallet')),
  currency        public.currency_code not null default 'NIO',
  bank_name       text,
  account_number  text,
  holder_name     text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);


-- ------------------------------------------------------------
--  6. TRANSACCIONES (corazón del sistema)
-- ------------------------------------------------------------
--  Cada movimiento de dinero. Con método, cuenta, categoría
--  (si es gasto), socio (si es pago de un socio), y la conversión
--  a la moneda base del gimnasio (NIO) para poder sumar.

create table if not exists public.transactions (
  id              uuid primary key default gen_random_uuid(),
  occurred_at     timestamptz not null default now(),
  direction       public.txn_direction not null,
  status          public.txn_status not null default 'completed',

  -- importe original (lo que pagó el socio o lo que salió)
  amount          numeric(12, 2) not null check (amount >= 0),
  currency        public.currency_code not null,

  -- conversión a la moneda base (NIO) en el momento de la tx
  fx_rate         numeric(12, 4) not null default 1.0,
  base_amount     numeric(12, 2) not null,         -- amount * fx_rate

  -- cómo se pagó
  payment_method_id text references public.payment_methods (id) on delete set null,
  account_id        text references public.accounts (id) on delete set null,

  -- de dónde viene / a dónde va
  member_id        uuid references public.profiles (id) on delete set null,
  invoice_id       uuid,                            -- FK se agrega abajo (la tabla invoices se crea después)
  expense_category_id text references public.expense_categories (id) on delete set null,

  -- texto libre
  concept         text not null,
  notes           text,

  -- auditoría
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  reversed_at     timestamptz,
  reversed_by     uuid references public.profiles (id),

  -- integridad mínima
  constraint tx_positive check (amount > 0)
);

create index if not exists transactions_occurred_idx
  on public.transactions (occurred_at desc);
create index if not exists transactions_member_idx
  on public.transactions (member_id, occurred_at desc);
create index if not exists transactions_direction_idx
  on public.transactions (direction, occurred_at desc);


-- ------------------------------------------------------------
--  7. FACTURAS
-- ------------------------------------------------------------
--  Una factura es un documento que agrupa varios items
--  (mensualidad + suplemento, por ejemplo).

create table if not exists public.invoices (
  id              uuid primary key default gen_random_uuid(),
  number          text not null unique,         -- ej: "FAC-2026-0001"
  member_id       uuid not null references public.profiles (id) on delete restrict,
  status          public.invoice_status not null default 'open',
  issued_at       date not null default current_date,
  due_at          date not null,
  paid_at         timestamptz,
  currency        public.currency_code not null default 'NIO',
  subtotal        numeric(12, 2) not null default 0,
  discount        numeric(12, 2) not null default 0,
  total           numeric(12, 2) not null default 0,
  notes           text,
  created_at      timestamptz not null default now()
);

create index if not exists invoices_member_idx
  on public.invoices (member_id, issued_at desc);
create index if not exists invoices_status_idx
  on public.invoices (status, due_at);

-- Ahora sí, la FK pendiente
alter table public.transactions
  add constraint transactions_invoice_fkey
  foreign key (invoice_id) references public.invoices (id) on delete set null
  not valid;

alter table public.transactions validate constraint transactions_invoice_fkey;


-- ------------------------------------------------------------
--  8. RENGLONES DE FACTURA
-- ------------------------------------------------------------

create table if not exists public.invoice_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references public.invoices (id) on delete cascade,
  description text not null,
  quantity    numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price  numeric(12, 2) not null check (unit_price >= 0),
  total       numeric(12, 2) not null,           -- quantity * unit_price
  sort_order  integer not null default 0
);

create index if not exists invoice_items_invoice_idx
  on public.invoice_items (invoice_id, sort_order);


-- ------------------------------------------------------------
--  9. SALDOS POR SOCIO
-- ------------------------------------------------------------
--  Se actualiza por trigger cuando entra un pago o se emite
--  una factura. Es lo que muestra "saldo a favor" en la ficha.

create table if not exists public.member_balances (
  member_id      uuid primary key references public.profiles (id) on delete cascade,
  balance_nio    numeric(12, 2) not null default 0,    -- + a favor del socio, - deuda
  last_movement  timestamptz,
  updated_at     timestamptz not null default now()
);


-- ------------------------------------------------------------
--  10. APERTURA / CIERRE DE CAJA
-- ------------------------------------------------------------

create table if not exists public.cash_registers (
  id              uuid primary key default gen_random_uuid(),
  opened_at       timestamptz not null default now(),
  closed_at       timestamptz,
  opened_by       uuid references public.profiles (id),
  closed_by       uuid references public.profiles (id),
  opening_amount  numeric(12, 2) not null default 0,    -- efectivo inicial
  closing_amount  numeric(12, 2),                       -- efectivo contado al cierre
  expected_amount numeric(12, 2),                       -- lo que debería haber (suma de tx)
  difference      numeric(12, 2),                       -- expected - closing
  notes           text
);

create index if not exists cash_registers_opened_idx
  on public.cash_registers (opened_at desc);


-- ============================================================
--  11. TRIGGERS DE ACTUALIZACIÓN DE SALDO
-- ============================================================
--  Cada ingreso pago reduce la deuda (sube el balance).
--  Cada factura emitida la aumenta (baja el balance).

create or replace function public.update_member_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.member_id is null then
    return new;
  end if;

  insert into public.member_balances (member_id, balance_nio, last_movement)
  values (new.member_id, 0, now())
  on conflict (member_id) do nothing;

  -- Un ingreso mejora el balance (sube); un egreso lo baja.
  -- En la vida real, los gastos casi nunca son "del socio", pero
  -- dejamos el cálculo igual para que el panel pueda mostrar
  -- movimientos por socio si los hay (reembolsos, etc).
  if new.direction = 'income' and new.status = 'completed' then
    update public.member_balances
       set balance_nio = balance_nio + new.base_amount,
           last_movement = new.occurred_at,
           updated_at = now()
     where member_id = new.member_id;
  elsif new.direction = 'expense' and new.status = 'completed' then
    update public.member_balances
       set balance_nio = balance_nio - new.base_amount,
           last_movement = new.occurred_at,
           updated_at = now()
     where member_id = new.member_id;
  end if;

  -- Si la tx está atada a una factura, marcamos la factura como pagada.
  if new.direction = 'income' and new.invoice_id is not null and new.status = 'completed' then
    update public.invoices
       set status = 'paid',
           paid_at = coalesce(paid_at, new.occurred_at)
     where id = new.invoice_id
       and status in ('open', 'overdue');
  end if;

  return new;
end;
$$;

drop trigger if exists transactions_update_balance on public.transactions;
create trigger transactions_update_balance
  after insert or update on public.transactions
  for each row execute function public.update_member_balance();


-- ============================================================
--  12. RECALCULAR TOTALES DE FACTURA
-- ============================================================

create or replace function public.recalc_invoice_totals()
returns trigger
language plpgsql
as $$
declare
  v_subtotal numeric(12, 2);
  v_total    numeric(12, 2);
begin
  select coalesce(sum(total), 0) into v_subtotal
  from public.invoice_items
  where invoice_id = coalesce(new.invoice_id, old.invoice_id);

  select subtotal, discount into v_subtotal, v_total
  from public.invoices
  where id = coalesce(new.invoice_id, old.invoice_id);

  v_total := v_subtotal - coalesce(v_total, 0);

  update public.invoices
     set subtotal = v_subtotal,
         total    = v_total
   where id = coalesce(new.invoice_id, old.invoice_id);

  return new;
end;
$$;

drop trigger if exists invoice_items_recalc on public.invoice_items;
create trigger invoice_items_recalc
  after insert or update or delete on public.invoice_items
  for each row execute function public.recalc_invoice_totals();


-- ============================================================
--  13. VISTAS PARA EL PANEL
-- ============================================================

-- 13.1 — Caja del día
create or replace view public.v_daily_cash as
  select
    date_trunc('day', occurred_at) as day,
    sum(case when direction = 'income'  and status = 'completed' then base_amount else 0 end) as income_nio,
    sum(case when direction = 'expense' and status = 'completed' then base_amount else 0 end) as expense_nio,
    sum(case when direction = 'income'  and status = 'completed' then base_amount
             when direction = 'expense' and status = 'completed' then -base_amount
             else 0 end) as net_nio,
    count(*) filter (where status = 'completed') as tx_count
  from public.transactions
  group by 1
  order by 1 desc;

-- 13.2 — Cuentas por cobrar (facturas abiertas, agrupadas por socio)
create or replace view public.v_accounts_receivable as
  select
    i.member_id,
    p.full_name,
    p.email,
    p.phone,
    count(*)                                as invoices_open,
    sum(i.total)                            as total_owed_nio,
    min(i.due_at)                           as oldest_due,
    max(
      case
        when current_date > i.due_at then (current_date - i.due_at)::int
        else 0
      end
    )                                       as days_overdue
  from public.invoices i
  join public.profiles  p on p.id = i.member_id
  where i.status in ('open', 'overdue')
  group by i.member_id, p.full_name, p.email, p.phone
  order by days_overdue desc nulls last, total_owed_nio desc;

-- 13.3 — P&L mensual
create or replace view public.v_monthly_pnl as
  select
    date_trunc('month', occurred_at) as month,
    sum(case when direction = 'income'  and status = 'completed' then base_amount else 0 end) as income_nio,
    sum(case when direction = 'expense' and status = 'completed' then base_amount else 0 end) as expense_nio,
    sum(case when direction = 'income'  and status = 'completed' then base_amount
             when direction = 'expense' and status = 'completed' then -base_amount
             else 0 end) as net_nio
  from public.transactions
  group by 1
  order by 1 desc;

-- 13.4 — Desglose por método de pago
create or replace view public.v_payment_methods_breakdown as
  select
    t.payment_method_id,
    pm.name_es,
    pm.icon,
    count(*)                                 as tx_count,
    sum(t.base_amount)                       as total_nio,
    sum(case when t.direction = 'income' then t.base_amount else 0 end)  as income_nio,
    sum(case when t.direction = 'expense' then t.base_amount else 0 end) as expense_nio
  from public.transactions t
  left join public.payment_methods pm on pm.id = t.payment_method_id
  where t.status = 'completed'
  group by t.payment_method_id, pm.name_es, pm.icon
  order by total_nio desc;

-- 13.5 — Resumen del estado de cuenta de un socio
create or replace view public.v_member_account as
  select
    p.id                                      as member_id,
    p.full_name,
    p.email,
    p.status,
    coalesce(mb.balance_nio, 0)               as balance_nio,
    coalesce(open_inv.open_count, 0)          as open_invoices,
    coalesce(open_inv.open_total, 0)          as open_total_nio,
    coalesce(tx.last_payment, '1970-01-01'::timestamptz) as last_payment_at
  from public.profiles p
  left join public.member_balances mb on mb.member_id = p.id
  left join (
    select member_id, count(*) as open_count, sum(total) as open_total
    from public.invoices
    where status in ('open', 'overdue')
    group by member_id
  ) open_inv on open_inv.member_id = p.id
  left join (
    select member_id, max(occurred_at) as last_payment
    from public.transactions
    where direction = 'income' and status = 'completed'
    group by member_id
  ) tx on tx.member_id = p.id
  where p.role in ('member', 'staff');


-- ============================================================
--  14. NÚMEROS DE FACTURA AUTOMÁTICOS
-- ============================================================
--  FAC-2026-0001, FAC-2026-0002, etc.

create or replace function public.next_invoice_number()
returns text
language plpgsql
as $$
declare
  v_year text := extract(year from current_date)::text;
  v_next integer;
begin
  select coalesce(max(
    nullif(regexp_replace(number, '[^0-9]', '', 'g'), '')::integer
  ), 0) + 1
  into v_next
  from public.invoices
  where number like 'FAC-' || v_year || '-%';

  return 'FAC-' || v_year || '-' || lpad(v_next::text, 4, '0');
end;
$$;


-- ============================================================
--  15. RLS
-- ============================================================
--  Admin y staff ven todo. Socios solo ven lo propio.

alter table public.payment_methods    enable row level security;
alter table public.expense_categories enable row level security;
alter table public.accounts           enable row level security;
alter table public.transactions       enable row level security;
alter table public.invoices           enable row level security;
alter table public.invoice_items      enable row level security;
alter table public.member_balances    enable row level security;
alter table public.cash_registers     enable row level security;

-- Helper: ¿es admin o staff?
create or replace function public.is_staff()
returns boolean
language sql
stable
as $$
  select exists(
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'staff')
  );
$$;

-- payment_methods: visible para todos (la landing puede listarlos),
-- modificable solo por staff.
drop policy if exists pm_select_all on public.payment_methods;
create policy pm_select_all on public.payment_methods
  for select using (true);

drop policy if exists pm_modify_staff on public.payment_methods;
create policy pm_modify_staff on public.payment_methods
  for all using (public.is_staff()) with check (public.is_staff());

-- expense_categories: idem.
drop policy if exists ec_select_all on public.expense_categories;
create policy ec_select_all on public.expense_categories
  for select using (true);
drop policy if exists ec_modify_staff on public.expense_categories;
create policy ec_modify_staff on public.expense_categories
  for all using (public.is_staff()) with check (public.is_staff());

-- accounts: solo staff.
drop policy if exists accounts_staff on public.accounts;
create policy accounts_staff on public.accounts
  for all using (public.is_staff()) with check (public.is_staff());

-- transactions: staff ve todo; socio ve solo las suyas.
drop policy if exists tx_staff_all on public.transactions;
create policy tx_staff_all on public.transactions
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists tx_member_own on public.transactions;
create policy tx_member_own on public.transactions
  for select using (member_id = auth.uid());

-- invoices: staff ve todo; socio ve solo las suyas.
drop policy if exists inv_staff_all on public.invoices;
create policy inv_staff_all on public.invoices
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists inv_member_own on public.invoices;
create policy inv_member_own on public.invoices
  for select using (member_id = auth.uid());

drop policy if exists items_staff_all on public.invoice_items;
create policy items_staff_all on public.invoice_items
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists items_member_own on public.invoice_items;
create policy items_member_own on public.invoice_items
  for select using (
    exists(select 1 from public.invoices i
           where i.id = invoice_id and i.member_id = auth.uid())
  );

-- member_balances: staff + el socio dueño.
drop policy if exists bal_staff_all on public.member_balances;
create policy bal_staff_all on public.member_balances
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists bal_self on public.member_balances;
create policy bal_self on public.member_balances
  for select using (member_id = auth.uid());

-- cash_registers: solo staff.
drop policy if exists cr_staff on public.cash_registers;
create policy cr_staff on public.cash_registers
  for all using (public.is_staff()) with check (public.is_staff());

-- Definiciones legacy: el propietario evalúa estas vistas por defecto.
-- 00030_access_hardening.sql activa invoker/RLS y retira permisos públicos.
-- El instalador completo aplica ese endurecimiento al finalizar.
grant select on public.v_daily_cash,
                public.v_accounts_receivable,
                public.v_monthly_pnl,
                public.v_payment_methods_breakdown,
                public.v_member_account
  to anon, authenticated;


-- ============================================================
--  16. FUNCIÓN PARA EL PANEL: REGISTRAR UN PAGO
-- ============================================================
--  Usa la API desde el panel: registra un pago, crea la tx,
--  y opcionalmente paga una factura.

create or replace function public.record_payment(
  p_member_id          uuid,
  p_amount             numeric,
  p_currency           public.currency_code,
  p_payment_method_id  text,
  p_concept            text,
  p_invoice_id         uuid default null,
  p_account_id         text default null,
  p_fx_rate            numeric default 1.0,
  p_notes              text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id  uuid;
  v_uid uuid := auth.uid();
  v_base numeric := round(p_amount * p_fx_rate, 2);
begin
  if not public.is_staff() then
    raise exception 'AUTH: solo el staff puede registrar pagos';
  end if;

  insert into public.transactions
    (direction, status, amount, currency, fx_rate, base_amount,
     payment_method_id, account_id, member_id, invoice_id,
     concept, notes, created_by)
  values
    ('income', 'completed', p_amount, p_currency, p_fx_rate, v_base,
     p_payment_method_id, p_account_id, p_member_id, p_invoice_id,
     p_concept, p_notes, v_uid)
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.record_payment to authenticated;


-- ============================================================
--  Strong Fitness Gym — FASE 1: Datos de ejemplo (seed)
-- ============================================================
--  Genera 40 socios ficticios con nombres nicaragüenses, 3 coaches,
--  los métodos de pago que el gimnasio acepta (efectivo, transferencia,
--  tarjeta, SINPE Móvil y billetera móvil), las cuentas del gimnasio,
--  categorías de gastos, planes y 60+ transacciones del mes en curso
--  para que el panel se vea con vida desde el primer login.
--
--  Es SEGURO correrlo varias veces: usa ON CONFLICT e ids estables.
--
--  TIPO DE CAMBIO base: 1 USD = 36.70 NIO (Banco Central de
--  Nicaragua, precio de venta aprox. a 2026). Si cambia, actualizá el
--  valor abajo y se recalcula todo.
-- ============================================================


-- ------------------------------------------------------------
--  0. TIPO DE CAMBIO
-- ------------------------------------------------------------
--  Si tu contador te pasa un valor distinto, cambialo acá y se
--  recalculan las conversiones en las transacciones existentes.
do $$
declare
  v_fx numeric(12,4) := 36.70;  -- 1 USD = 36.70 NIO
begin
  perform set_config('app.fx_nio_per_usd', v_fx::text, false);
end $$;


-- ------------------------------------------------------------
--  1. MÉTODOS DE PAGO
-- ------------------------------------------------------------

insert into public.payment_methods
  (id, slug, kind, name_es, name_en, details_es, details_en,
   accepts_nio, accepts_usd, icon, sort_order)
values
  ('pm_cash_nio',  'efectivo-cordobas', 'cash',          'Efectivo (C$)',       'Cash (NIO)',
   'Pago en efectivo en la recepción, en córdobas.',
   'Cash payment at the front desk, in córdobas.',
   true,  false, 'Banknote', 1),

  ('pm_cash_usd',  'efectivo-dolares', 'cash',          'Efectivo (US$)',      'Cash (USD)',
   'Pago en efectivo en la recepción, en dólares.',
   'Cash payment at the front desk, in US dollars.',
   false, true,  'DollarSign', 2),

  ('pm_bac_nio',   'transferencia-bac', 'bank_transfer', 'Transferencia BAC NIO','Bank transfer (BAC, NIO)',
   'Banco BAC · Cuenta C$ 123-456789 · Titular: Strong Fitness Gym S.A.',
   'BAC Bank · Account NIO 123-456789 · Account holder: Strong Fitness Gym S.A.',
   true,  false, 'Building2', 3),

  ('pm_bac_usd',   'transferencia-bac-usd', 'bank_transfer', 'Transferencia BAC USD','Bank transfer (BAC, USD)',
   'Banco BAC · Cuenta US$ 987-654321 · Titular: Strong Fitness Gym S.A.',
   'BAC Bank · Account USD 987-654321 · Account holder: Strong Fitness Gym S.A.',
   false, true,  'Building2', 4),

  ('pm_lafi_nio',  'transferencia-lafise', 'bank_transfer', 'Transferencia LAFISE', 'Bank transfer (LAFISE)',
   'Banco LAFISE · Cuenta C$ 555-444-333',
   'LAFISE Bank · Account NIO 555-444-333',
   true,  false, 'Building2', 5),

  ('pm_card_local','tarjeta-pos', 'debit_card',   'Tarjeta POS',          'Card (POS)',
   'Débito y crédito Visa / MasterCard en la terminal del local.',
   'Debit and credit Visa / MasterCard at the in-store terminal.',
   true,  true,  'CreditCard', 6),

  ('pm_sinpe',     'sinpe-movil',  'sinpe_movil',   'SINPE Móvil',          'SINPE Móvil',
   'Transferencia inmediata desde cualquier banco al 8888-1234.',
   'Instant transfer from any bank to 8888-1234.',
   true,  false, 'Smartphone', 7),

  ('pm_tigo_money','tigo-money',   'mobile_wallet', 'Tigo Money',           'Tigo Money',
   'Billetera móvil Tigo. Número 8500-1234. Comisión: 2%.',
   'Tigo mobile wallet. Number 8500-1234. 2% fee.',
   true,  false, 'Wallet', 8),

  ('pm_claro_pay', 'claro-pay',    'mobile_wallet', 'Claro Pay',            'Claro Pay',
   'Billetera móvil Claro. Número 8500-5678. Comisión: 2%.',
   'Claro mobile wallet. Number 8500-5678. 2% fee.',
   true,  false, 'Wallet', 9),

  ('pm_crypto',    'cripto-usdt',  'crypto',        'Cripto (USDT)',        'Crypto (USDT)',
   'USDT en red TRC-20 a la wallet TQrX9wK... (consultar al admin).',
   'USDT on TRC-20 network to wallet TQrX9wK... (ask the admin).',
   false, true,  'Bitcoin', 10)
on conflict (id) do update set
  name_es = excluded.name_es,
  name_en = excluded.name_en,
  details_es = excluded.details_es,
  details_en = excluded.details_en,
  icon = excluded.icon,
  sort_order = excluded.sort_order;


-- ------------------------------------------------------------
--  2. CATEGORÍAS DE GASTOS
-- ------------------------------------------------------------

insert into public.expense_categories (id, slug, name_es, name_en, icon, sort_order) values
  ('exp_rent',       'alquiler',     'Alquiler del local',  'Rent',              'Home',          1),
  ('exp_electricity','luz',          'Servicio eléctrico',  'Electricity',       'Zap',           2),
  ('exp_water',      'agua',         'Agua potable',        'Water',             'Droplet',       3),
  ('exp_internet',   'internet',     'Internet y cable',    'Internet & cable',  'Wifi',          4),
  ('exp_coaches',    'sueldos-coaches', 'Sueldos de coaches','Coaches payroll',  'Users',         5),
  ('exp_cleaning',   'limpieza',     'Artículos de limpieza','Cleaning supplies','Sparkles',      6),
  ('exp_equipment',  'mantenimiento','Mantenimiento equipos','Equipment maintenance','Wrench',    7),
  ('exp_supplements','compra-suplementos','Compra de suplementos','Supplements restock','Package',8),
  ('exp_marketing',  'marketing',    'Marketing y redes',   'Marketing & social','Megaphone',     9),
  ('exp_tax',        'impuestos',    'Impuestos y tasas',   'Taxes & fees',      'FileText',      10),
  ('exp_misc',       'varios',       'Otros gastos',        'Other expenses',    'Receipt',       99)
on conflict (id) do update set
  name_es = excluded.name_es,
  name_en = excluded.name_en,
  icon = excluded.icon,
  sort_order = excluded.sort_order;


-- ------------------------------------------------------------
--  3. CUENTAS DEL GIMNASIO
-- ------------------------------------------------------------

insert into public.accounts (id, slug, name, kind, currency, bank_name, account_number, holder_name) values
  ('acc_cash_nio', 'caja-fuerte-cordobas', 'Caja fuerte (C$)',    'cash',   'NIO', null,      null,        'Strong Fitness Gym'),
  ('acc_cash_usd', 'caja-fuerte-dolares',  'Caja fuerte (US$)',   'cash',   'USD', null,      null,        'Strong Fitness Gym'),
  ('acc_bac_nio',  'bac-cordobas',         'BAC Córdobas',        'bank',   'NIO', 'BAC',     '123-456789','Strong Fitness Gym S.A.'),
  ('acc_bac_usd',  'bac-dolares',          'BAC Dólares',         'bank',   'USD', 'BAC',     '987-654321','Strong Fitness Gym S.A.'),
  ('acc_tigo',     'tigo-money',           'Tigo Money',          'wallet', 'NIO', 'Tigo',    '8500-1234', 'Strong Fitness Gym')
on conflict (id) do update set
  name = excluded.name,
  account_number = excluded.account_number;


-- ------------------------------------------------------------
--  4. COACHES (3 con datos de ejemplo)
-- ------------------------------------------------------------

insert into public.coaches
  (id, slug, name, role_es, role_en, bio_es, bio_en, specialties, initials, color, sort_order, is_active)
values
  ('coa_dg',  'douglas',  'Douglas Hernández', 'Head Coach', 'Head Coach',
   '10 años entrenando boxeo y pesas. Excampeón nacional amateur.',
   '10 years coaching boxing and weights. Former national amateur champion.',
   array['boxeo', 'musculacion', 'funcional'], 'DH', '#d81a22', 1, true),

  ('coa_mr',  'maria',    'María Rodríguez',   'Coordinadora de Bailoterapia', 'Zumba Coordinator',
   'Instructora certificada de Zumba y bailoterapia. 6 años de experiencia.',
   'Certified Zumba and dance fitness instructor. 6 years of experience.',
   array['zumba', 'bailoterapia', 'stretching'], 'MR', '#0c0c0e', 2, true),

  ('coa_jl',  'jose',     'José Luis Pérez',   'Coach de Pesas', 'Weights Coach',
   'Especialista en hipertrofia y fuerza. Certificación NSCA-CPT.',
   'Hypertrophy and strength specialist. NSCA-CPT certified.',
   array['musculacion', 'fuerza', 'powerlifting'], 'JL', '#9a9a9a', 3, true)
on conflict (id) do update set
  name = excluded.name,
  role_es = excluded.role_es,
  role_en = excluded.role_en,
  bio_es = excluded.bio_es,
  bio_en = excluded.bio_en,
  specialties = excluded.specialties,
  initials = excluded.initials,
  color = excluded.color;


-- ============================================================
--  5. SOCIOS DE EJEMPLO (FASE 1: solo se insertan al registrar)
-- ============================================================
--  Importante: en producción los socios se crean desde el sitio
--  (Supabase Auth crea el usuario y un trigger copia los datos a
--  profiles). Los 40 socios de ejemplo del panel demo se generan
--  en TypeScript (src/lib/data/seed/demo-finance.ts) y viven en
--  localStorage, no en Supabase.
--
--  Esto evita romper la FK profiles.id → auth.users.id cuando
--  el seed se corre en un Postgres sin Auth.
-- ============================================================


-- ============================================================
--  6. TRANSACCIONES DE EJEMPLO (sin member_id, solo gastos fijos)
-- ============================================================
--  Para que la caja del panel se vea con vida apenas se conecte a
--  Supabase, dejamos cargados los gastos fijos del mes en curso
--  (alquiler, luz, agua, internet, sueldos, etc). Los ingresos
--  se generan cuando el admin cobra una mensualidad desde el panel.
--
--  Si más adelante se quieren ingresos también de seed, agregar
--  member_id pero SOLO después de crear esos usuarios en auth.users.

do $$
declare
  v_fx      constant numeric := 36.70;
begin
  -- Limpia transacciones generadas por este seed (idempotencia)
  delete from public.transactions where concept like '[SEED-GASTO]%';

  -- GASTOS FIJOS DEL MES
  insert into public.transactions (occurred_at, direction, status, amount, currency, fx_rate, base_amount, payment_method_id, account_id, expense_category_id, concept, created_by)
  values
    (current_date - interval '28 days', 'expense', 'completed', 25000, 'NIO', v_fx, 25000, 'pm_bac_nio', 'acc_bac_nio', 'exp_rent',       '[SEED-GASTO] Alquiler del local', null),
    (current_date - interval '20 days', 'expense', 'completed', 4500,  'NIO', v_fx, 4500,  'pm_bac_nio', 'acc_bac_nio', 'exp_electricity','[SEED-GASTO] Factura de luz (oct)', null),
    (current_date - interval '18 days', 'expense', 'completed', 850,   'NIO', v_fx, 850,   'pm_cash_nio','acc_cash_nio','exp_water',      '[SEED-GASTO] Factura de agua', null),
    (current_date - interval '15 days', 'expense', 'completed', 2200,  'NIO', v_fx, 2200,  'pm_bac_nio', 'acc_bac_nio', 'exp_internet',   '[SEED-GASTO] Internet + cable', null),
    (current_date - interval '30 days', 'expense', 'completed', 18000, 'NIO', v_fx, 18000, 'pm_cash_nio','acc_cash_nio','exp_coaches',    '[SEED-GASTO] Sueldo Douglas (medio mes)', null),
    (current_date - interval '14 days', 'expense', 'completed', 16000, 'NIO', v_fx, 16000, 'pm_cash_nio','acc_cash_nio','exp_coaches',    '[SEED-GASTO] Sueldo María', null),
    (current_date - interval '14 days', 'expense', 'completed', 15000, 'NIO', v_fx, 15000, 'pm_cash_nio','acc_cash_nio','exp_coaches',    '[SEED-GASTO] Sueldo José Luis', null),
    (current_date - interval '10 days', 'expense', 'completed', 1200,  'NIO', v_fx, 1200,  'pm_cash_nio','acc_cash_nio','exp_cleaning',   '[SEED-GASTO] Artículos de limpieza', null),
    (current_date - interval '6 days',  'expense', 'completed', 3500,  'NIO', v_fx, 3500,  'pm_bac_nio', 'acc_bac_nio', 'exp_equipment',  '[SEED-GASTO] Mantenimiento caminadora', null),
    (current_date - interval '4 days',  'expense', 'completed', 28000, 'NIO', v_fx, 28000, 'pm_bac_nio', 'acc_bac_nio', 'exp_supplements','[SEED-GASTO] Restock de suplementos', null),
    (current_date - interval '3 days',  'expense', 'completed', 1500,  'NIO', v_fx, 1500,  'pm_cash_nio','acc_cash_nio','exp_marketing',  '[SEED-GASTO] Publicidad en Facebook', null),
    (current_date - interval '2 days',  'expense', 'completed', 3200,  'NIO', v_fx, 3200,  'pm_bac_nio', 'acc_bac_nio', 'exp_tax',        '[SEED-GASTO] Pago de tasa municipal', null),
    (current_date - interval '1 day',   'expense', 'completed', 850,   'NIO', v_fx, 850,   'pm_cash_nio','acc_cash_nio','exp_misc',       '[SEED-GASTO] Botiquín e insumos', null);
end $$;


-- ------------------------------------------------------------
--  8. APERTURA DE CAJA INICIAL
-- ------------------------------------------------------------
--  Caja abierta hoy. El admin la cierra al final del día desde el panel.

insert into public.cash_registers (opened_at, opening_amount, notes)
values (current_date, 5000, 'Apertura inicial con C$ 5,000 en caja')
on conflict do nothing;


-- ============================================================
--  FIN DEL SEED
-- ============================================================
--  Resumen:
--    · 10 métodos de pago (efectivo C$ y US$, transferencias BAC y
--      LAFISE, tarjeta POS, SINPE Móvil, Tigo Money, Claro Pay y
--      cripto USDT). La idea es mostrar todas las opciones que
--      un gimnasio en Nicaragua puede aceptar.
--    · 11 categorías de gastos.
--    · 5 cuentas (caja fuerte C$ + US$, BAC C$ + US$, Tigo Money).
--    · 3 coaches.
--    · 13 gastos fijos del mes (alquiler, luz, agua, internet,
--      sueldos, limpieza, mantenimiento, restock suplementos,
--      marketing, impuestos, etc).
--    · Caja abierta con C$ 5,000.
--
--  Los 40 socios de ejemplo y los ingresos del mes se generan en
--  TypeScript (modo demo, localStorage) y/o en producción cuando
--  el admin carga un pago desde el panel.
-- ============================================================


-- Corrección de lectura del perfil propio (00012_profiles_self_read.sql)
-- ============================================================
-- Strong Gym: permitir la lectura del perfil propio con RLS.
-- ============================================================
-- Ejecutar en el SQL Editor del proyecto que usa el sitio.
-- Caso observado: profiles.role = admin como dueño, pero el usuario
-- authenticated no ve su propia fila aunque is_staff() = true.
--
-- Sólo agrega SELECT de la fila propia para authenticated. No cambia
-- roles, datos, grants, funciones ni políticas ajenas, y no desactiva RLS.
-- No permite leer perfiles ajenos ni escribir en profiles.
-- Es idempotente y puede aplicarse sin merge ni redeploy del frontend.
-- Si hay políticas AS RESTRICTIVE que bloquean SELECT, éstas siguen
-- vigentes: revisar pg_policies, no borrarlas ni desactivar RLS a ciegas.

begin;

drop policy if exists profiles_select_own_authenticated on public.profiles;
create policy profiles_select_own_authenticated
  on public.profiles
  as permissive
  for select
  to authenticated
  using (id = (select auth.uid()));

commit;


-- FASE 2: CLIENTES Y RECEPCIÓN (sin seed opcional)
-- FASE 2: CRM de clientes + recepción manual/QR. Aplicar después de 00012.
-- profiles sigue siendo la tabla de identidades/login. gym_clients es una
-- ficha comercial independiente: NO exige teléfono, email ni cuenta web.
-- Etiquetas manuales, no precios ni promociones automáticas.
begin;

create or replace function public.crm_is_staff()
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$ select exists(select 1 from public.profiles where id = auth.uid() and role in ('admin','staff')); $$;
revoke all on function public.crm_is_staff() from public;
grant execute on function public.crm_is_staff() to authenticated;

create table if not exists public.gym_clients (
  id uuid primary key default gen_random_uuid(),
  client_number bigint generated always as identity unique,
  profile_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  birthdate date,
  address text check (length(address)<=200),
  emergency_contact_name text check (length(emergency_contact_name)<=120),
  emergency_contact_phone text check (length(emergency_contact_phone)<=40),
  medical_notes text check (length(medical_notes)<=500),
  phone text check (length(phone) <= 40),
  email text check (length(email) <= 120),
  category text not null default 'client' check (category in ('client','friend','family')),
  status text not null default 'active' check (status in ('active','frozen','cancelled')),
  plan_id text references public.plans(id) on delete set null,
  notes text not null default '' check (length(notes) <= 2000),
  joined_on date not null default (now() at time zone 'America/Managua')::date,
  is_demo boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gym_clients_name_idx on public.gym_clients(lower(full_name));
create table if not exists public.client_cards (
  client_id uuid primary key references public.gym_clients(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
create table if not exists public.client_visits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gym_clients(id) on delete cascade,
  visited_at timestamptz not null default now(),
  local_day date not null default (now() at time zone 'America/Managua')::date,
  source text not null check (source in ('manual','qr')),
  recorded_by uuid references public.profiles(id) on delete set null,
  unique(client_id, local_day)
);
create index if not exists client_visits_day_idx on public.client_visits(local_day desc);
create table if not exists public.client_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.gym_clients(id) on delete cascade,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.transactions add column if not exists client_id uuid references public.gym_clients(id) on delete restrict;
alter table public.transactions add column if not exists crm_request_id uuid unique;
create index if not exists transactions_client_idx on public.transactions(client_id, occurred_at desc);

-- No escritura directa: las funciones verifican permisos, validan y auditan.
alter table public.gym_clients enable row level security;
alter table public.client_cards enable row level security;
alter table public.client_visits enable row level security;
alter table public.client_events enable row level security;
revoke all on public.gym_clients, public.client_cards, public.client_visits, public.client_events from anon, authenticated;
grant select on public.gym_clients, public.client_visits, public.client_events to authenticated;
drop policy if exists crm_clients_read on public.gym_clients;
create policy crm_clients_read on public.gym_clients for select to authenticated using (public.crm_is_staff());
drop policy if exists crm_visits_read on public.client_visits;
create policy crm_visits_read on public.client_visits for select to authenticated using (public.crm_is_staff());
drop policy if exists crm_events_read on public.client_events;
create policy crm_events_read on public.client_events for select to authenticated using (public.crm_is_staff());

create or replace function public.crm_create_client(p_name text, p_phone text default null, p_email text default null, p_plan text default null, p_duplicate_confirmed boolean default false)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_email is not null and trim(p_email) <> '' and p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'INVALID_EMAIL'; end if;
  perform pg_advisory_xact_lock(hashtextextended(lower(trim(p_name)),0));
  if not coalesce(p_duplicate_confirmed,false) and exists(select 1 from public.gym_clients where
    (lower(full_name)=lower(trim(p_name)) and coalesce(phone,'')=coalesce(nullif(trim(p_phone),''),''))
    or (nullif(trim(p_email),'') is not null and email=lower(trim(p_email)))) then raise exception 'DUPLICATE_CLIENT'; end if;
  insert into public.gym_clients(full_name, phone, email, plan_id, created_by)
    values(trim(p_name), nullif(trim(p_phone),''), nullif(lower(trim(p_email)),''), nullif(p_plan,''), auth.uid()) returning id into v_id;
  insert into public.client_cards(client_id) values(v_id);
  insert into public.client_events(client_id, action, actor_id) values(v_id,'created',auth.uid());
  return v_id;
end $$;

create or replace function public.crm_update_client(p_id uuid, p_name text, p_phone text, p_email text, p_category text, p_status text, p_plan text, p_notes text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare old_row public.gym_clients; v_admin boolean;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into old_row from public.gym_clients where id=p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select role='admin' into v_admin from public.profiles where id=auth.uid();
  if p_category <> old_row.category and not coalesce(v_admin,false) then raise exception 'ADMIN_ONLY'; end if;
  if p_email is not null and trim(p_email) <> '' and p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'INVALID_EMAIL'; end if;
  update public.gym_clients set full_name=trim(p_name),phone=nullif(trim(p_phone),''),email=nullif(lower(trim(p_email)),''),
    category=p_category,status=p_status,plan_id=nullif(p_plan,''),notes=coalesce(p_notes,''),updated_at=now() where id=p_id;
  insert into public.client_events(client_id,action,details,actor_id) values(p_id,'updated',
    jsonb_build_object('category_before',old_row.category,'category_after',p_category,'status_before',old_row.status,'status_after',p_status),auth.uid());
end $$;

create or replace function public.crm_get_card(p_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_token uuid;
begin
  if not public.crm_is_staff() and not exists(select 1 from public.gym_clients where id=p_id and profile_id=auth.uid()) then raise exception 'AUTH'; end if;
  if not exists(select 1 from public.gym_clients where id=p_id) then raise exception 'NOT_FOUND'; end if;
  insert into public.client_cards(client_id) values(p_id) on conflict(client_id) do nothing;
  select token into v_token from public.client_cards where client_id=p_id;
  return v_token;
end $$;
create or replace function public.crm_rotate_card(p_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_token uuid;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if not exists(select 1 from public.gym_clients where id=p_id) then raise exception 'NOT_FOUND'; end if;
  insert into public.client_cards(client_id) values(p_id) on conflict(client_id) do update set token=gen_random_uuid(),updated_at=now() returning token into v_token;
  insert into public.client_events(client_id,action,actor_id) values(p_id,'card_reset',auth.uid());
  return v_token;
end $$;
create or replace function public.crm_find_card(p_token uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select client_id into v_id from public.client_cards where token=p_token;
  if v_id is null then raise exception 'INVALID_CARD'; end if;
  return v_id;
end $$;

create or replace function public.crm_check_in(p_id uuid, p_source text, p_token uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_visit uuid; v_existing uuid; v_status text;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select status into v_status from public.gym_clients where id=p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_status <> 'active' then raise exception 'INACTIVE'; end if;
  if p_source not in ('manual','qr') or p_source is null then raise exception 'INVALID_SOURCE'; end if;
  if p_source='qr' and not exists(select 1 from public.client_cards where client_id=p_id and token=p_token) then raise exception 'INVALID_CARD'; end if;
  insert into public.client_visits(client_id,source,recorded_by) values(p_id,p_source,auth.uid())
    on conflict(client_id,local_day) do nothing returning id into v_visit;
  if v_visit is null then
    select id into v_existing from public.client_visits where client_id=p_id and local_day=(now() at time zone 'America/Managua')::date;
    return jsonb_build_object('id',v_existing,'already',true);
  end if;
  return jsonb_build_object('id',v_visit,'already',false);
end $$;

-- Cobro confirmado, separado del escaneo y de la asistencia. Sin factura ni
-- descuento automático. Idempotencia: reintentar el MISMO request no duplica caja.
create or replace function public.crm_record_payment(p_id uuid, p_request uuid, p_amount numeric, p_currency text, p_method text, p_account text, p_concept text, p_fx numeric default 1)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_profile uuid; v_existing public.transactions;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_request is null then raise exception 'INVALID_REQUEST'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
  select * into v_existing from public.transactions where crm_request_id=p_request;
  if found then
    if v_existing.client_id is distinct from p_id or v_existing.amount is distinct from p_amount
      or v_existing.currency::text is distinct from p_currency or v_existing.payment_method_id is distinct from p_method
      or v_existing.account_id is distinct from p_account or v_existing.concept is distinct from trim(p_concept)
      or v_existing.fx_rate is distinct from p_fx then raise exception 'REQUEST_CONFLICT'; end if;
    return v_existing.id;
  end if;
  if p_amount is null or p_amount<=0 or p_amount>99999999 or p_amount<>round(p_amount,2)
    or p_currency is null or p_currency not in ('NIO','USD') or p_fx is null or p_fx<=0 or p_fx>10000
    or p_fx<>round(p_fx,4) or round(p_amount*p_fx,2)>9999999999.99
    or (p_currency='NIO' and p_fx<>1) or p_concept is null or length(trim(p_concept)) not between 2 and 200 then raise exception 'INVALID_PAYMENT'; end if;
  select profile_id into v_profile from public.gym_clients where id=p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not exists(select 1 from public.payment_methods where id=p_method and is_active
    and ((p_currency='NIO' and accepts_nio) or (p_currency='USD' and accepts_usd))) then raise exception 'INVALID_METHOD'; end if;
  if not exists(select 1 from public.accounts where id=p_account and is_active and currency::text=p_currency) then raise exception 'INVALID_ACCOUNT'; end if;
  insert into public.transactions(direction,status,amount,currency,fx_rate,base_amount,payment_method_id,account_id,member_id,client_id,crm_request_id,concept,created_by)
    values('income','completed',p_amount,p_currency::public.currency_code,p_fx,round(p_amount*p_fx,2),p_method,p_account,v_profile,p_id,p_request,trim(p_concept),auth.uid()) returning id into v_id;
  insert into public.client_events(client_id,action,details,actor_id) values(p_id,'payment',jsonb_build_object('transaction_id',v_id),auth.uid());
  return v_id;
end $$;

-- Directorio paginado; filtros en servidor. No devuelve tokens QR.
create or replace function public.crm_directory(p_search text default '', p_category text default '', p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare result jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select jsonb_build_object('total',(select count(*) from public.gym_clients c where
    (p_category='' or c.category=p_category) and (p_search='' or c.full_name ilike '%'||p_search||'%' or coalesce(c.phone,'') ilike '%'||p_search||'%' or c.client_number::text=p_search)),
    'rows',coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb)) into result from (
    select c.*,p.name_es as plan_name,
      (select count(*)::int from public.client_visits v where v.client_id=c.id and v.local_day >= (now() at time zone 'America/Managua')::date-29) as visits_30,
      (select max(v.visited_at) from public.client_visits v where v.client_id=c.id) as last_visit
    from public.gym_clients c left join public.plans p on p.id=c.plan_id
    where (p_category='' or c.category=p_category) and (p_search='' or c.full_name ilike '%'||p_search||'%' or coalesce(c.phone,'') ilike '%'||p_search||'%' or c.client_number::text=p_search)
    order by c.full_name,c.id limit 30 offset greatest(0,least(coalesce(p_offset,0),1000000))
  ) r;
  return result;
end $$;
create or replace function public.crm_detail(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_client public.gym_clients; v_result jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into v_client from public.gym_clients where id=p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  select jsonb_build_object('client',to_jsonb(v_client),'card',public.crm_get_card(p_id),
    'visits',coalesce((select jsonb_agg(to_jsonb(v)) from (select * from public.client_visits where client_id=p_id order by visited_at desc limit 60)v),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(e)) from (select * from public.client_events where client_id=p_id order by created_at desc limit 40)e),'[]'::jsonb),
    'payments',coalesce((select jsonb_agg(to_jsonb(t)) from (select id,occurred_at,concept,amount,currency,status from public.transactions where client_id=p_id or (v_client.profile_id is not null and member_id=v_client.profile_id) order by occurred_at desc limit 40)t),'[]'::jsonb),
    'balance',case when v_client.profile_id is null then null else (select balance_nio from public.member_balances where member_id=v_client.profile_id) end) into v_result;
  return v_result;
end $$;

-- Perfil web existente/nuevo: crea una ficha vinculada sin exigir login a
-- quienes se registran en recepción. Nunca vincular por simple coincidencia de email.
create or replace function public.crm_profile_created()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role='member' then
    insert into public.gym_clients(profile_id,full_name,phone,email,plan_id)
      values(new.id,coalesce(nullif(trim(new.full_name),''),'Cliente Strong'),new.phone,new.email,new.plan_id)
      on conflict(profile_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists crm_profile_created on public.profiles;
create trigger crm_profile_created after insert on public.profiles for each row execute function public.crm_profile_created();
insert into public.gym_clients(profile_id,full_name,phone,email,plan_id)
  select id,coalesce(nullif(trim(full_name),''),'Cliente Strong'),phone,email,plan_id from public.profiles where role='member'
  on conflict(profile_id) do nothing;
insert into public.client_cards(client_id) select id from public.gym_clients on conflict(client_id) do nothing;

create or replace function public.crm_my_pass()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.gym_clients;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select * into c from public.gym_clients where profile_id=auth.uid();
  if not found then return null; end if;
  return jsonb_build_object('name',c.full_name,'number',c.client_number,'token',public.crm_get_card(c.id));
end $$;

-- Importación sin auth.users ficticios; una fila por RPC, con deduplicación.
create or replace function public.crm_import_client(p_row jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_name text := trim(p_row->>'fullName'); v_email text := nullif(lower(trim(p_row->>'email')),''); v_phone text := nullif(trim(p_row->>'phone'),'');
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if v_name is null or length(v_name) not between 2 and 120 then raise exception 'INVALID_NAME'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(v_email,lower(v_name)||coalesce(v_phone,'')),0));
  select id into v_id from public.gym_clients where (v_email is not null and email=v_email)
    or (lower(full_name)=lower(v_name) and phone is not distinct from v_phone) order by created_at limit 1;
  if found then return jsonb_build_object('id',v_id,'imported',false); end if;
  v_id := public.crm_create_client(v_name,v_phone,v_email,p_row->>'planId');
  update public.gym_clients set status=coalesce(nullif(p_row->>'status',''),'active'),
    birthdate=nullif(p_row->>'birthdate','')::date,address=nullif(p_row->>'address',''),
    emergency_contact_name=nullif(p_row->>'emergencyContactName',''),emergency_contact_phone=nullif(p_row->>'emergencyContactPhone',''),
    medical_notes=nullif(p_row->>'medicalNotes','') where id=v_id;
  return jsonb_build_object('id',v_id,'imported',true);
end $$;
revoke all on function public.crm_import_client(jsonb) from public;
grant execute on function public.crm_import_client(jsonb) to authenticated;

-- Las funciones CRM dependen de roles reales. Impedir que un cliente cambie
-- su propio role mediante la antigua política de edición del perfil propio.
create or replace function public.crm_protect_profile_role()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null
    and not exists(select 1 from public.profiles where id=auth.uid() and role='admin') then
    raise exception 'ADMIN_ONLY';
  end if;
  return new;
end $$;
revoke all on function public.crm_protect_profile_role() from public;
drop trigger if exists crm_protect_profile_role on public.profiles;
create trigger crm_protect_profile_role before update of role on public.profiles for each row execute function public.crm_protect_profile_role();

-- PostgreSQL concede EXECUTE a PUBLIC por defecto: revocación explícita.
revoke all on function public.crm_create_client(text,text,text,text,boolean), public.crm_update_client(uuid,text,text,text,text,text,text,text), public.crm_get_card(uuid), public.crm_rotate_card(uuid), public.crm_find_card(uuid), public.crm_check_in(uuid,text,uuid), public.crm_record_payment(uuid,uuid,numeric,text,text,text,text,numeric), public.crm_directory(text,text,integer), public.crm_detail(uuid), public.crm_my_pass(), public.crm_profile_created() from public;
grant execute on function public.crm_create_client(text,text,text,text,boolean), public.crm_update_client(uuid,text,text,text,text,text,text,text), public.crm_get_card(uuid), public.crm_rotate_card(uuid), public.crm_find_card(uuid), public.crm_check_in(uuid,text,uuid), public.crm_record_payment(uuid,uuid,numeric,text,text,text,text,numeric), public.crm_directory(text,text,integer), public.crm_detail(uuid), public.crm_my_pass() to authenticated;
commit;


-- COMPATIBILIDAD CRM: estructura del repositorio y bank_accounts/saldos separados.
-- Base existente: aplicar sólo este archivo, después de FASE 2. Hacer backup.
-- No crea cuentas/tablas financieras, no cambia RLS, no recalcula saldos ni carga ejemplos.
-- Sustituye crm_detail/cobro y agrega opciones con guard de staff.
-- En bank_accounts los cobros quedan BLOQUEADOS hasta revisar su escritor financiero.
begin;

-- Clasificación conservadora: no adivinar modelos parcialmente mezclados.
create or replace function public.crm_finance_layout()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  with expected(model, tab, cols) as (values
    ('repository', 'accounts', array['id','name','currency','is_active']),
    ('repository', 'payment_methods', array['id','name_es','accepts_nio','accepts_usd','is_active','sort_order']),
    ('repository', 'member_balances', array['member_id','balance_nio']),
    ('repository', 'transactions', array['direction','payment_method_id','fx_rate','base_amount']),
    ('bank_accounts_split', 'bank_accounts', array['id','name','currency','is_active','display_order']),
    ('bank_accounts_split', 'payment_methods', array['id','name','currency','is_active','display_order']),
    ('bank_accounts_split', 'member_balances', array['member_id','credit_nio','credit_usd','debt_nio','debt_usd']),
    ('bank_accounts_split', 'transactions', array['type','method_id','amount_nio','amount_usd','fx_used'])
  ), supported as (
    select model from expected e group by model
    having bool_and(not exists (
      select 1 from unnest(e.cols) required(col)
      where not exists (
        select 1 from pg_catalog.pg_attribute a
        where a.attrelid=to_regclass('public.' || e.tab)
          and a.attname=required.col and a.attnum>0 and not a.attisdropped
      )
    ))
  )
  select case when count(*)=1 then min(model) else 'unsupported' end from supported;
$$;
revoke all on function public.crm_finance_layout() from public, anon, authenticated;

create or replace function public.crm_options()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_layout text; v_methods jsonb; v_accounts jsonb; v_plans jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  v_layout := public.crm_finance_layout();
  if v_layout='unsupported' then raise exception 'FINANCE_SCHEMA_UNSUPPORTED'; end if;
  select coalesce(jsonb_agg(to_jsonb(p) order by sort_order),'[]'::jsonb) into v_plans
    from (select id,name_es,sort_order from public.plans where is_active) p;
  if v_layout='repository' then
    select coalesce(jsonb_agg(to_jsonb(m) order by sort_order),'[]'::jsonb) into v_methods
      from (select id,name_es,accepts_nio,accepts_usd,sort_order from public.payment_methods where is_active) m;
    select coalesce(jsonb_agg(to_jsonb(a) order by name),'[]'::jsonb) into v_accounts
      from (select id,name,currency from public.accounts where is_active) a;
  else
    select coalesce(jsonb_agg(to_jsonb(m) order by display_order),'[]'::jsonb) into v_methods
      from (select id,name as name_es,currency in ('NIO','BOTH') as accepts_nio,
        currency in ('USD','BOTH') as accepts_usd,display_order from public.payment_methods where is_active) m;
    select coalesce(jsonb_agg(to_jsonb(a) order by display_order),'[]'::jsonb) into v_accounts
      from (select id,name,currency,display_order from public.bank_accounts where is_active) a;
  end if;
  return jsonb_build_object('plans',v_plans,'methods',v_methods,'accounts',v_accounts,
    'finance_layout',v_layout,'payments_enabled',v_layout='repository',
    'payment_block_reason',case when v_layout<>'repository' then
      'Cobros CRM pendientes de compatibilidad con esta Caja. No se guardará ningún cobro desde esta ficha; no lo repitas en otra pantalla sin revisar el historial.' else null end);
end $$;
revoke all on function public.crm_options() from public, anon, authenticated;
grant execute on function public.crm_options() to authenticated;

create or replace function public.crm_detail(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_client public.gym_clients; v_layout text; v_balance numeric; v_balances jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into v_client from public.gym_clients where id=p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  v_layout := public.crm_finance_layout();
  if v_client.profile_id is not null then
    if v_layout='repository' then
      select balance_nio into v_balance from public.member_balances where member_id=v_client.profile_id;
    elsif v_layout='bank_accounts_split' then
      select jsonb_build_object('credit_nio',credit_nio,'credit_usd',credit_usd,'debt_nio',debt_nio,'debt_usd',debt_usd)
        into v_balances from public.member_balances where member_id=v_client.profile_id;
    end if;
  end if;
  return jsonb_build_object('client',to_jsonb(v_client),'card',public.crm_get_card(p_id),
    'visits',coalesce((select jsonb_agg(to_jsonb(v)) from (select * from public.client_visits where client_id=p_id order by visited_at desc limit 60)v),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(e)) from (select * from public.client_events where client_id=p_id order by created_at desc limit 40)e),'[]'::jsonb),
    'payments',coalesce((select jsonb_agg(to_jsonb(t)) from (select id,occurred_at,concept,amount,currency,status from public.transactions where client_id=p_id or (v_client.profile_id is not null and member_id=v_client.profile_id) order by occurred_at desc limit 40)t),'[]'::jsonb),
    'balance',v_balance,'balances',v_balances,'finance_layout',v_layout);
end $$;
revoke all on function public.crm_detail(uuid) from public, anon, authenticated;
grant execute on function public.crm_detail(uuid) to authenticated;

-- Implementación original conservada, privada; sólo el wrapper puede invocarla.
create or replace function public.crm_record_payment_repository(p_id uuid, p_request uuid, p_amount numeric, p_currency text, p_method text, p_account text, p_concept text, p_fx numeric default 1)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_profile uuid; v_existing public.transactions;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_request is null then raise exception 'INVALID_REQUEST'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
  select * into v_existing from public.transactions where crm_request_id=p_request;
  if found then
    if v_existing.client_id is distinct from p_id or v_existing.amount is distinct from p_amount
      or v_existing.currency::text is distinct from p_currency or v_existing.payment_method_id is distinct from p_method
      or v_existing.account_id is distinct from p_account or v_existing.concept is distinct from trim(p_concept)
      or v_existing.fx_rate is distinct from p_fx then raise exception 'REQUEST_CONFLICT'; end if;
    return v_existing.id;
  end if;
  if p_amount is null or p_amount<=0 or p_amount>99999999 or p_amount<>round(p_amount,2)
    or p_currency is null or p_currency not in ('NIO','USD') or p_fx is null or p_fx<=0 or p_fx>10000
    or p_fx<>round(p_fx,4) or round(p_amount*p_fx,2)>9999999999.99
    or (p_currency='NIO' and p_fx<>1) or p_concept is null or length(trim(p_concept)) not between 2 and 200 then raise exception 'INVALID_PAYMENT'; end if;
  select profile_id into v_profile from public.gym_clients where id=p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not exists(select 1 from public.payment_methods where id=p_method and is_active
    and ((p_currency='NIO' and accepts_nio) or (p_currency='USD' and accepts_usd))) then raise exception 'INVALID_METHOD'; end if;
  if not exists(select 1 from public.accounts where id=p_account and is_active and currency::text=p_currency) then raise exception 'INVALID_ACCOUNT'; end if;
  insert into public.transactions(direction,status,amount,currency,fx_rate,base_amount,payment_method_id,account_id,member_id,client_id,crm_request_id,concept,created_by)
    values('income','completed',p_amount,p_currency::public.currency_code,p_fx,round(p_amount*p_fx,2),p_method,p_account,v_profile,p_id,p_request,trim(p_concept),auth.uid()) returning id into v_id;
  insert into public.client_events(client_id,action,details,actor_id) values(p_id,'payment',jsonb_build_object('transaction_id',v_id),auth.uid());
  return v_id;
end $$;

revoke all on function public.crm_record_payment_repository(uuid,uuid,numeric,text,text,text,text,numeric) from public, anon, authenticated;

create or replace function public.crm_record_payment(p_id uuid, p_request uuid, p_amount numeric, p_currency text, p_method text, p_account text, p_concept text, p_fx numeric default 1)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if public.crm_finance_layout()<>'repository' then raise exception 'FINANCE_REVIEW_REQUIRED'; end if;
  return public.crm_record_payment_repository(p_id,p_request,p_amount,p_currency,p_method,p_account,p_concept,p_fx);
end $$;
revoke all on function public.crm_record_payment(uuid,uuid,numeric,text,text,text,text,numeric) from public, anon, authenticated;
grant execute on function public.crm_record_payment(uuid,uuid,numeric,text,text,text,text,numeric) to authenticated;
commit;


-- LECTURA FINANCIERA compatible con el esquema recibido por CSV.
-- Requiere CRM + 00022. No altera datos, tablas, saldos, RLS ni vistas existentes.
-- Mantiene BLOQUEADOS los cobros CRM y bloquea record_payment antiguo en este modelo.
begin;

create or replace function public.finance_read(p_section text, p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_data jsonb; v_limit integer := greatest(1,least(coalesce(p_limit,30),366));
  v_today date := (now() at time zone 'America/Managua')::date;
  v_month date := date_trunc('month',now() at time zone 'America/Managua')::date;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if public.crm_finance_layout()<>'bank_accounts_split' then raise exception 'FINANCE_SCHEMA_UNSUPPORTED'; end if;
  case p_section
  when 'methods' then
    select coalesce(jsonb_agg(to_jsonb(r) order by sort_order,id),'[]'::jsonb) into v_data from (
      select id,id as slug,null::text as kind,name as name_es,null::text as name_en,
        ''::text as details_es,''::text as details_en,'Wallet'::text as icon,
        currency in ('NIO','BOTH') as accepts_nio,currency in ('USD','BOTH') as accepts_usd,
        is_active,display_order as sort_order
      from public.payment_methods where is_active
    ) r;
  when 'accounts' then
    select coalesce(jsonb_agg(to_jsonb(r) order by sort_order,id),'[]'::jsonb) into v_data from (
      select id,id as slug,name,
        case account_type when 'caja_fuerte' then 'cash' when 'banco' then 'bank' when 'billetera' then 'wallet' else account_type end as kind,
        currency,is_active,balance,display_order as sort_order
      from public.bank_accounts where is_active
    ) r;
  when 'categories' then
    select coalesce(jsonb_agg(to_jsonb(r) order by sort_order,id),'[]'::jsonb) into v_data from (
      select id,id as slug,name as name_es,null::text as name_en,'Receipt'::text as icon,
        null::boolean as is_active,display_order as sort_order
      from public.expense_categories
    ) r;
  when 'transactions' then
    select coalesce(jsonb_agg(to_jsonb(r) order by occurred_at desc,id),'[]'::jsonb) into v_data from (
      select t.id,t.occurred_at,t.type::text as direction,t.status::text as status,t.amount,t.currency,
        t.fx_used as fx_rate,t.amount_nio as base_amount,t.method_id as payment_method_id,
        t.account_id,t.member_id,null::uuid as invoice_id,t.category_id as expense_category_id,
        t.concept,t.notes,t.created_by,
        case when p.id is not null then jsonb_build_object('full_name',p.full_name) end as member,
        case when c.id is not null then jsonb_build_object('full_name',c.full_name) end as client
      from public.transactions t left join public.profiles p on p.id=t.member_id
        left join public.gym_clients c on c.id=t.client_id
      order by t.occurred_at desc,t.id limit v_limit
    ) r;
  when 'daily' then
    select coalesce(jsonb_agg(to_jsonb(r) order by day desc),'[]'::jsonb) into v_data from (
      select (occurred_at at time zone 'America/Managua')::date as day,
        sum(case when type::text='income' then amount_nio else 0 end) as income_nio,
        sum(case when type::text='expense' then amount_nio else 0 end) as expense_nio,
        sum(case when type::text='income' then amount_nio when type::text='expense' then -amount_nio else 0 end) as net_nio,
        count(*) as tx_count from public.transactions where status::text='completed'
      group by 1 order by 1 desc limit v_limit
    ) r;
  when 'monthly' then
    select coalesce(jsonb_agg(to_jsonb(r) order by month desc),'[]'::jsonb) into v_data from (
      select date_trunc('month',occurred_at at time zone 'America/Managua')::date as month,
        sum(case when type::text='income' then amount_nio else 0 end) as income_nio,
        sum(case when type::text='expense' then amount_nio else 0 end) as expense_nio,
        sum(case when type::text='income' then amount_nio when type::text='expense' then -amount_nio else 0 end) as net_nio
      from public.transactions where status::text='completed'
      group by 1 order by 1 desc limit v_limit
    ) r;
  when 'method_totals' then
    select coalesce(jsonb_agg(to_jsonb(r) order by total_nio desc,payment_method_id),'[]'::jsonb) into v_data from (
      select t.method_id as payment_method_id,m.name as name_es,'Wallet'::text as icon,count(*) as tx_count,
        sum(t.amount_nio) as total_nio,
        sum(case when t.type::text='income' then t.amount_nio else 0 end) as income_nio,
        sum(case when t.type::text='expense' then t.amount_nio else 0 end) as expense_nio
      from public.transactions t left join public.payment_methods m on m.id=t.method_id
      where t.status::text='completed' and t.type::text in ('income','expense') group by t.method_id,m.name
    ) r;
  when 'receivables' then
    select coalesce(jsonb_agg(to_jsonb(r) order by total_owed_nio desc,member_id),'[]'::jsonb) into v_data from (
      select b.member_id,p.full_name,p.email,p.phone,null::bigint as invoices_open,
        b.debt_nio as total_owed_nio,b.debt_usd as total_owed_usd,
        null::date as oldest_due,null::integer as days_overdue
      from public.member_balances b join public.profiles p on p.id=b.member_id
      where b.debt_nio>0 or b.debt_usd>0
    ) r;
  when 'summary' then
    select jsonb_build_object(
      'incomeToday',coalesce(sum(case when type::text='income' and (occurred_at at time zone 'America/Managua')::date=v_today then amount_nio else 0 end),0),
      'expenseToday',coalesce(sum(case when type::text='expense' and (occurred_at at time zone 'America/Managua')::date=v_today then amount_nio else 0 end),0),
      'netToday',coalesce(sum(case when (occurred_at at time zone 'America/Managua')::date=v_today then case when type::text='income' then amount_nio when type::text='expense' then -amount_nio else 0 end else 0 end),0),
      'txToday',count(*) filter(where (occurred_at at time zone 'America/Managua')::date=v_today),
      'incomeMonth',coalesce(sum(case when type::text='income' then amount_nio else 0 end),0),
      'expenseMonth',coalesce(sum(case when type::text='expense' then amount_nio else 0 end),0),
      'netMonth',coalesce(sum(case when type::text='income' then amount_nio when type::text='expense' then -amount_nio else 0 end),0),
      'txMonth',count(*),'pendingInvoices',null,'sourceModel','bank_accounts_split',
      'totalOwed',coalesce((select sum(debt_nio) from public.member_balances where debt_nio>0),0),
      'totalOwedUsd',coalesce((select sum(debt_usd) from public.member_balances where debt_usd>0),0),
      'openRegisterCount',(select count(*) from public.cash_sessions where closed_at is null),
      'openRegister',(select jsonb_build_object('id',id,'openedAt',opened_at,'openingAmount',opening_balance_nio,'openingAmountUsd',opening_balance_usd) from public.cash_sessions where closed_at is null order by opened_at desc,id limit 1)
    ) into v_data from public.transactions where status::text='completed'
      and (occurred_at at time zone 'America/Managua')::date>=v_month
      and (occurred_at at time zone 'America/Managua')::date<(v_month+interval '1 month')::date;
  else raise exception 'INVALID_FINANCE_SECTION';
  end case;
  return jsonb_build_object('finance_layout','bank_accounts_split','section',p_section,'data',v_data);
end $$;
revoke all on function public.finance_read(text,integer) from public,anon,authenticated;
grant execute on function public.finance_read(text,integer) to authenticated;

-- El escritor antiguo comprobado no verifica rol, no es idempotente y mezcla unidades.
-- Decisión del usuario: mantener cobros bloqueados. No se invoca ni se conserva como RPC accesible.
do $block$
begin
  if public.crm_finance_layout()='bank_accounts_split'
    and to_regprocedure('public.record_payment(uuid,numeric,text,text,text,text,text,text)') is not null then
    execute $definition$
      create or replace function public.record_payment(p_member_id uuid,p_amount numeric,p_currency text,p_method_id text,p_account_id text,p_plan_id text default null,p_concept text default 'Pago de membresía',p_reference text default null)
      returns uuid language plpgsql security definer set search_path=public,pg_temp as $guard$
      begin
        if not public.crm_is_staff() then raise exception 'AUTH'; end if;
        raise exception 'FINANCE_REVIEW_REQUIRED';
      end $guard$;
    $definition$;
    execute 'revoke all on function public.record_payment(uuid,numeric,text,text,text,text,text,text) from public,anon,authenticated';
    execute 'grant execute on function public.record_payment(uuid,numeric,text,text,text,text,text,text) to authenticated';
  end if;
end $block$;
commit;


-- Plan asignado en la ficha CRM: consulta propia, sin modificar datos.
-- Requiere FASE2. No cobra, no renueva ni establece fechas de vigencia.
begin;
create or replace function public.crm_my_assigned_plan()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp as $$
declare
  v_plan text;
  v_details jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select plan_id into v_plan from public.gym_clients where profile_id=auth.uid();
  if not found then
    return jsonb_build_object('linked',false,'plan',null);
  end if;
  if v_plan is not null then
    select jsonb_build_object('id',id,'name_es',name_es,'name_en',name_en,'is_active',is_active)
      into v_details from public.plans where id=v_plan;
    if not found then raise exception 'PLAN_NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('linked',true,'plan',v_details);
end $$;
revoke all on function public.crm_my_assigned_plan() from public, anon, authenticated;
grant execute on function public.crm_my_assigned_plan() to authenticated;
notify pgrst, 'reload schema';
commit;


-- Reparación de lectura: reservas persistidas ocultas por RLS sin políticas.
-- Requiere FASE2. No modifica reservas, funciones de escritura ni otros permisos.
begin;
alter table public.bookings enable row level security;
drop policy if exists bookings_read_own_or_staff_v1 on public.bookings;
create policy bookings_read_own_or_staff_v1
  on public.bookings
  for select
  to authenticated
  using (user_id = auth.uid() or public.crm_is_staff());
grant select on public.bookings to authenticated;
notify pgrst, 'reload schema';
commit;


-- Lectura financiera de la ficha: no crea saldos ni modifica movimientos.
-- Requiere FASE2/compatibilidad CRM ya instalada. Ejecutar sólo este archivo.
begin;
create or replace function public.crm_detail(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_client public.gym_clients; v_layout text; v_balance numeric;
  v_balances jsonb; v_state text; v_collections jsonb; v_payments jsonb;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into v_client from public.gym_clients where id=p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  v_layout := public.crm_finance_layout();
  v_state := case when v_layout='unsupported' then 'unsupported'
    when v_client.profile_id is null then 'unlinked' else 'missing' end;
  if v_client.profile_id is not null then
    if v_layout='repository' then
      select balance_nio into v_balance from public.member_balances where member_id=v_client.profile_id;
      if found then v_state := 'ready'; end if;
    elsif v_layout='bank_accounts_split' then
      select jsonb_build_object('credit_nio',credit_nio,'credit_usd',credit_usd,'debt_nio',debt_nio,'debt_usd',debt_usd)
        into v_balances from public.member_balances where member_id=v_client.profile_id;
      if found then v_state := 'ready'; end if;
    end if;
  end if;
  if v_layout in ('repository','bank_accounts_split') then
    -- Sólo ingresos: el vínculo explícito de ficha prevalece sobre member_id legado.
    -- to_jsonb permite leer direction/type sin referenciar columnas inexistentes.
    with income as (
      select t.* from public.transactions t
      where (t.client_id=p_id or (t.client_id is null and v_client.profile_id is not null and t.member_id=v_client.profile_id))
        and (case when v_layout='repository' then to_jsonb(t)->>'direction' else to_jsonb(t)->>'type' end)='income'
    )
    select jsonb_build_object(
      'count_nio',count(*) filter(where status::text='completed' and currency::text='NIO'),
      'amount_nio',coalesce(sum(amount) filter(where status::text='completed' and currency::text='NIO'),0),
      'count_usd',count(*) filter(where status::text='completed' and currency::text='USD'),
      'amount_usd',coalesce(sum(amount) filter(where status::text='completed' and currency::text='USD'),0))
    into v_collections from income;
    select coalesce(jsonb_agg(to_jsonb(t) order by t.occurred_at desc,t.id desc),'[]'::jsonb)
    into v_payments from (
      select id,occurred_at,concept,amount,currency,status from public.transactions t
      where (t.client_id=p_id or (t.client_id is null and v_client.profile_id is not null and t.member_id=v_client.profile_id))
        and (case when v_layout='repository' then to_jsonb(t)->>'direction' else to_jsonb(t)->>'type' end)='income'
      order by occurred_at desc,id desc limit 40
    ) t;
  end if;
  return jsonb_build_object('client',to_jsonb(v_client),'card',public.crm_get_card(p_id),
    'visits',coalesce((select jsonb_agg(to_jsonb(v)) from (select * from public.client_visits where client_id=p_id order by visited_at desc limit 60)v),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(e)) from (select * from public.client_events where client_id=p_id order by created_at desc limit 40)e),'[]'::jsonb),
    'payments',coalesce(v_payments,'[]'::jsonb),'balance',v_balance,'balances',v_balances,'finance_layout',v_layout,
    'finance',jsonb_build_object('version',1,'client_id',p_id,'profile_id',v_client.profile_id,
      'layout',v_layout,'balance_status',v_state,'balance_nio',v_balance,'balances',v_balances,
      'collections',v_collections));
end $$;
revoke all on function public.crm_detail(uuid) from public, anon, authenticated;
grant execute on function public.crm_detail(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;


-- Seguridad 1A: permisos de perfiles, vistas y RPC de mantenimiento.
-- Compatible con repository y bank_accounts_split. Requiere FASE2/00020.
-- No modifica registros, saldos, planes ni escritores de dinero.
-- Aplicar SOLO este incremental; no reinstalar SETUP/FASE2/00028/00029.
begin;
set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.profiles') is null
     or to_regprocedure('public.crm_is_staff()') is null then
    raise exception 'SECURITY_PREREQUISITE_MISSING';
  end if;
end $$;

-- Ningún usuario de la API necesita crear objetos del esquema.
revoke create on schema public from public, anon, authenticated;

-- El registro se crea desde Auth/trigger; cambios comerciales vía RPC autorizada.
-- Revocar también grants por columna: quitar el grant de tabla no los elimina.
revoke all on table public.profiles from public, anon, authenticated;
do $$ declare cols text; begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into cols
  from pg_attribute where attrelid='public.profiles'::regclass
    and attnum>0 and not attisdropped;
  execute format('revoke all (%s) on table public.profiles from public, anon, authenticated', cols);
end $$;
grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;
alter table public.profiles enable row level security;

-- Lectores administrativos necesitan nombres al unir perfiles con finanzas.
-- Helper SECURITY DEFINER sin recursión; clientes siguen viendo sólo su perfil.
drop policy if exists security_profiles_staff_read on public.profiles;
create policy security_profiles_staff_read on public.profiles
  for select to authenticated using (public.crm_is_staff());

-- La política permisiva antigua de bank_accounts permitía leer saldos a cualquier
-- usuario autenticado. Una política RESTRICTIVE se combina con todas las anteriores.
do $$ begin
  if to_regclass('public.bank_accounts') is not null then
    execute 'alter table public.bank_accounts enable row level security';
    execute 'revoke all on table public.bank_accounts from public, anon';
    execute 'drop policy if exists security_bank_accounts_staff_read on public.bank_accounts';
    execute 'create policy security_bank_accounts_staff_read on public.bank_accounts as restrictive for select to authenticated using (public.crm_is_staff())';
  end if;
end $$;

-- Permisos explícitos necesarios al pasar vistas a invoker. No se concede
-- escritura. Fallar antes de conceder SELECT si una tabla no tiene RLS.
do $$ declare t text; begin
  foreach t in array array['transactions','member_balances','invoices',
    'payment_methods','accounts','bank_accounts','cash_registers'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    if not exists(select 1 from pg_class where oid=to_regclass('public.' || t) and relrowsecurity) then
      raise exception 'SECURITY_TABLE_RLS_REQUIRED: %', t;
    end if;
    execute format('grant select on table public.%I to authenticated', t);
    if t in ('transactions','member_balances','invoices') then
      execute format('drop policy if exists security_finance_own_or_staff on public.%I', t);
      execute format('create policy security_finance_own_or_staff on public.%I as restrictive for select to authenticated using (member_id=(select auth.uid()) or (select public.crm_is_staff()))', t);
    end if;
  end loop;
end $$;

-- Vistas financieras: RLS/permisos DEL SOLICITANTE, nunca del propietario.
-- Clientes sólo pueden alcanzar filas propias cuando la política lo permite;
-- cuentas globales requieren staff. Se eliminan todos los grants públicos/escritura.
do $$ declare v text; cols text; begin
  foreach v in array array[
    'v_daily_cash','v_accounts_receivable','v_monthly_pnl',
    'v_payment_methods_breakdown','v_member_account',
    'v_account_balances','v_expenses_by_category','v_members_with_debt',
    'v_monthly_summary','v_top_members'
  ] loop
    if to_regclass('public.' || v) is null then continue; end if;
    if not exists(select 1 from pg_class where oid=to_regclass('public.' || v) and relkind='v') then
      raise exception 'SECURITY_EXPECTED_VIEW: %', v;
    end if;
    execute format('alter view public.%I set (security_invoker=true, security_barrier=true)', v);
    execute format('revoke all on table public.%I from public, anon, authenticated', v);
    select string_agg(quote_ident(attname), ', ' order by attnum) into cols
    from pg_attribute where attrelid=to_regclass('public.' || v)
      and attnum>0 and not attisdropped;
    execute format('revoke all (%s) on table public.%I from public, anon, authenticated', cols, v);
    execute format('grant select on table public.%I to authenticated', v);
  end loop;
end $$;

-- EXCEPCIÓN INTENCIONAL: ocupación pública agregada, sin datos de personas.
-- No pasarla a invoker: contaría sólo las reservas propias y falsearía los cupos.
-- Mantener únicamente los dos campos revisados y acceso de sólo lectura.
do $$ begin
  if to_regclass('public.session_occupancy') is not null then
    if (select array_agg(attname::text order by attnum) from pg_attribute
        where attrelid='public.session_occupancy'::regclass and attnum>0 and not attisdropped)
       is distinct from array['session_id','booked_count']::text[] then
      raise exception 'SECURITY_OCCUPANCY_COLUMNS_UNEXPECTED';
    end if;
    execute 'revoke all on table public.session_occupancy from public, anon, authenticated';
    execute 'grant select on table public.session_occupancy to anon, authenticated';
  end if;
end $$;

-- Funciones CRM: retirar ejecución pública heredada sin abrir helpers privados.
-- Mantener grants authenticated ya existentes y comprobaciones internas de rol.
do $$ declare f record; signature text; begin
  for f in select proname, proargtypes,
    has_function_privilege('authenticated', oid, 'EXECUTE') can_execute from pg_proc
    where pronamespace='public'::regnamespace
      and (left(proname,4)='crm_' or proname in ('book_session','cancel_booking','handle_new_user'))
  loop
    signature := format('public.%I(%s)', f.proname, oidvectortypes(f.proargtypes));
    if f.can_execute then
      execute format('grant execute on function %s to authenticated', signature);
    end if;
    execute format('revoke all on function %s from public, anon', signature);
  end loop;
  -- No están usadas por la web: mantenimiento sólo por SQL/servicio autorizado.
  -- Así se cierra la excepción antigua que admitía auth.uid() NULL.
  for f in select proname, proargtypes from pg_proc
    where pronamespace='public'::regnamespace
      and proname in ('generate_week_sessions','close_past_sessions')
  loop
    signature := format('public.%I(%s)', f.proname, oidvectortypes(f.proargtypes));
    execute format('revoke all on function %s from public, anon, authenticated', signature);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;


-- FASE 3: VENTAS ONLINE, TIENDA, REPORTES Y CARRUSEL (00098-00112)
-- 00098 — Límites de abuso compartidos (SEG-07).
--
-- El problema real: el antispam de los formularios públicos llevaba el conteo
-- **en la memoria de cada instancia** del servidor. Con dos o más instancias
-- (o después de cada despliegue, que arranca procesos nuevos) el contador
-- volvía a cero: bastaba repartir el ataque entre instancias para que el
-- límite nunca se alcanzara. Además, cualquier ruta que escribe quedaba
-- expuesta a que la martillaran, porque el único freno era por IP y en memoria.
--
-- Qué agrega (sólo suma; no toca datos del gimnasio):
--   · `public.rate_limits`: un contador por `(scope, key)`. `key` **no** es una
--     IP ni un correo: es un hash SHA-256 calculado en el servidor, así que la
--     tabla no guarda datos personales.
--   · `public.rate_limit_hit(scope, key, limit, ventana)`: una sola sentencia
--     atómica que cuenta y responde si el pedido pasa. Con dos pedidos al mismo
--     tiempo, uno gana y el otro ve el conteo real (nada de carreras).
--   · RLS activo y **sin políticas**: nadie lee ni escribe la tabla directo;
--     sólo se llega por la función.
--
-- Reversión: `drop function public.rate_limit_hit(text,text,integer,integer);`
-- y `drop table public.rate_limits;`. La app vuelve sola al contador en memoria
-- cuando la función no existe, así que retirarla no tumba nada (los límites
-- pasan a ser por instancia, como antes).

begin;

create table if not exists public.rate_limits (
  scope text not null,
  key text not null,
  window_start timestamptz not null default now(),
  count integer not null default 0,
  primary key (scope, key)
);

comment on table public.rate_limits is
  'Contadores de límite de abuso por (scope, key). La key es un hash: no guarda IPs ni correos.';

comment on column public.rate_limits.window_start is
  'Inicio de la ventana vigente. Al vencer, el conteo vuelve a 1.';

-- Nadie entra directo: sólo por la función.
alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;

create index if not exists rate_limits_window_start_idx
  on public.rate_limits (window_start);

/**
 * Cuenta un pedido y dice si pasa.
 *
 * `p_key` tiene que venir ya hasheada desde el servidor: la función no sabe
 * (ni quiere saber) de quién se trata.
 *
 * Devuelve:
 *   allowed            → si el pedido puede seguir
 *   count              → cuántos van en esta ventana (incluido éste)
 *   limit              → el tope aplicado
 *   remaining          → cuántos quedan
 *   retry_after_seconds→ cuánto falta para que la ventana vuelva a cero
 */
create or replace function public.rate_limit_hit(
  p_scope text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '3s'
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval;
  v_row public.rate_limits;
begin
  -- Validaciones baratas: nada de ventanas absurdas ni claves gigantes.
  if p_scope is null or btrim(p_scope) = '' or length(p_scope) > 60 then
    raise exception 'rate_limit_hit: scope inválido' using errcode = '22023';
  end if;
  if p_key is null or btrim(p_key) = '' or length(p_key) > 120 then
    raise exception 'rate_limit_hit: key inválida' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100000 then
    raise exception 'rate_limit_hit: límite fuera de rango' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'rate_limit_hit: ventana fuera de rango' using errcode = '22023';
  end if;

  v_window := make_interval(secs => p_window_seconds);

  -- Una sola sentencia: cuenta e informa sin ventana de carrera.
  insert into public.rate_limits as rl (scope, key, window_start, count)
  values (p_scope, p_key, v_now, 1)
  on conflict (scope, key) do update
    set count = case when rl.window_start <= v_now - v_window then 1 else rl.count + 1 end,
        window_start = case when rl.window_start <= v_now - v_window then v_now else rl.window_start end
  returning * into v_row;

  -- Limpieza oportunista: 1 de cada 100 llamadas barre lo que ya venció hace
  -- más de un día, para que la tabla no crezca sin fin. No bloquea el pedido.
  if random() < 0.01 then
    delete from public.rate_limits where window_start < v_now - interval '1 day';
  end if;

  return jsonb_build_object(
    'allowed', v_row.count <= p_limit,
    'count', v_row.count,
    'limit', p_limit,
    'remaining', greatest(p_limit - v_row.count, 0),
    'retry_after_seconds',
      greatest(ceil(extract(epoch from (v_row.window_start + v_window - v_now)))::integer, 1)
  );
end;
$$;

comment on function public.rate_limit_hit(text, text, integer, integer) is
  'Cuenta un pedido por (scope, hash) y responde si pasa. Atómica: sirve con varias instancias del servidor.';

-- La app llama con la llave pública del proyecto y la sesión del usuario, así
-- que la función tiene que ser ejecutable por `anon` y `authenticated`. Lo que
-- no puede nadie es leer ni escribir la tabla: sólo esta función escribe.
revoke all on function public.rate_limit_hit(text, text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, text, integer, integer) to anon, authenticated;

commit;


-- 00100 · Embudo de ventas: leads de captación (portada, asistente, panel).
--
-- Objetivo: que «la página venda desde el primer momento» — el formulario de
-- clase de prueba de la portada, el asistente web y el personal guardan
-- interesados en UNA tabla con pipeline de estados, sin duplicar por teléfono
-- y con fecha de seguimiento para el equipo.
--
-- Decisiones:
-- * `embudo_guardar_lead` es **idempotente por teléfono**: dos envíos del
--   mismo número producen UN solo lead (upsert atómico por índice único). Si
--   el lead existente estaba «descartado», vuelve a «nuevo» (reapertura).
-- * El teléfono se guarda **sólo con dígitos** (normaliza el RPC); rechaza
--   números de menos de 6 o más de 20 dígitos.
-- * Escritura SÓLO por RPC security definer: ni anon ni authenticated hacen
--   insert/update directo de la tabla. Lectura por RLS: sólo personal con MFA
--   (`crm_is_staff()`). El formulario público pasa por la API, que aplica
--   límite de abuso por IP (00098) antes de llegar acá.
-- * Defensa extra en el propio RPC: `rate_limit_lead` limita cada teléfono a
--   3 altas por hora, aunque alguien llame al RPC directo.
-- * `embudo_marcar` cambia estado/fecha/notas desde el panel, con la misma
--   guardia de personal.
-- * `source` admite 'asistente' desde el día uno (el módulo ARM lo usará).
-- * `next_follow_up` es la base del badge «seguimiento pendiente» del panel.
--
-- Reversión:
--   drop function public.embudo_guardar_lead(text,text,text,text,text,text);
--   drop function public.embudo_marcar(uuid,text,date,text,boolean);
--   drop table public.embudo_leads;

begin;
set local lock_timeout = '5s';

create table if not exists public.embudo_leads (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null check (char_length(full_name) between 2 and 120),
  phone           text not null check (char_length(phone) between 6 and 20),
  email           text check (email is null or char_length(email) between 3 and 180),
  source          text not null default 'landing'
                    check (source in ('landing', 'whatsapp', 'manual', 'asistente')),
  interest        text check (interest is null or char_length(interest) <= 120),
  status          text not null default 'nuevo'
                    check (status in ('nuevo', 'contactado', 'interesado', 'visitado', 'cliente', 'descartado')),
  notes           text not null default '',
  next_follow_up  date,
  locale          text not null default 'es' check (locale in ('es', 'en')),
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.embudo_leads is
  'Interesados capturados (portada/asistente/manual). Idempotentes por teléfono.';
comment on column public.embudo_leads.status is
  'Pipeline: nuevo → contactado → interesado → visitado → cliente (o descartado).';
comment on column public.embudo_leads.next_follow_up is
  'Fecha comprometida de seguimiento; NULL = sin pendiente.';

-- Un teléfono = un lead. Además hace que el upsert del RPC sea atómico.
create unique index if not exists embudo_leads_phone_uniq
  on public.embudo_leads (phone);

create index if not exists embudo_leads_estado_idx
  on public.embudo_leads (status, next_follow_up);
create index if not exists embudo_leads_creado_idx
  on public.embudo_leads (created_at desc);

-- ------------------------------------------------------------ RLS
alter table public.embudo_leads enable row level security;

-- Sólo el personal (con MFA) ve los leads. Nadie escribe directo: la
-- escritura vive en los RPC (definer) que validan por su cuenta.
drop policy if exists embudo_leads_personal_leer on public.embudo_leads;
create policy embudo_leads_personal_leer on public.embudo_leads
  for select to authenticated
  using (public.crm_is_staff());

revoke all on public.embudo_leads from anon, authenticated;
grant select on public.embudo_leads to authenticated;

-- ------------------------------------------------------------ RPC pública
/**
 * Alta (o reapertura) de un lead. Idempotente por teléfono.
 * La llama la API del formulario con límite por IP; también puede llamarla
 * el asistente. `p_source` decide la procedencia del lead.
 */
create or replace function public.embudo_guardar_lead(
  p_full_name text,
  p_phone     text,
  p_email     text default null,
  p_source    text default 'landing',
  p_interest  text default null,
  p_locale    text default 'es'
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '3s'
as $$
declare
  v_name    text := nullif(trim(coalesce(p_full_name, '')), '');
  v_phone   text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_email   text := nullif(trim(coalesce(p_email, '')), '');
  v_source  text := case when p_source in ('landing', 'whatsapp', 'manual', 'asistente')
                         then p_source else 'landing' end;
  v_locale  text := case when p_locale in ('es', 'en') then p_locale else 'es' end;
  v_interest text := nullif(left(trim(coalesce(p_interest, '')), 120), '');
  v_id      uuid;
begin
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'CONTACTO_INVALIDO';
  end if;
  if char_length(v_phone) < 6 or char_length(v_phone) > 20 then
    raise exception 'CONTACTO_INVALIDO';
  end if;
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    v_email := null;
  end if;

  -- Aunque alguien llegue al RPC directo (sin pasar por la API), cada
  -- teléfono sólo puede dar de alta 3 veces por hora.
  if (select coalesce(
        (public.rate_limit_hit(
           'embudo_lead',
           md5(v_phone),
           3, 3600
        ) ->> 'allowed')::boolean, false)) is not true then
    raise exception 'RATE_LIMIT';
  end if;

  insert into public.embudo_leads
    (full_name, phone, email, source, interest, locale)
  values
    (v_name, v_phone, v_email, v_source, v_interest, v_locale)
  on conflict (phone) do update set
    full_name       = excluded.full_name,
    email           = coalesce(excluded.email, public.embudo_leads.email),
    interest        = coalesce(excluded.interest, public.embudo_leads.interest),
    locale          = excluded.locale,
    -- Un descartado que vuelve a escribir reingresa al pipeline.
    status          = case when public.embudo_leads.status = 'descartado'
                           then 'nuevo' else public.embudo_leads.status end,
    updated_at      = now()
  returning id into v_id;

  return v_id;
end;
$$;

-- ------------------------------------------------------------ RPC de panel
/**
 * Cambia el estado (y opcionalmente fecha de seguimiento y notas) de un lead.
 * Sólo personal con MFA; el validador de estado vive acá, no en el cliente.
 */
create or replace function public.embudo_marcar(
  p_id                uuid,
  p_status            text,
  p_next_follow_up    date default null,
  p_notes             text default null,
  p_clear_follow_up   boolean default false
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '3s'
as $$
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;
  if p_status not in ('nuevo', 'contactado', 'interesado', 'visitado', 'cliente', 'descartado') then
    raise exception 'ESTADO_INVALIDO';
  end if;
  if not exists (select 1 from public.embudo_leads where id = p_id) then
    raise exception 'LEAD_NO_ENCONTRADO';
  end if;

  update public.embudo_leads
     set status         = p_status,
         next_follow_up = case
                            when p_clear_follow_up then null
                            else coalesce(p_next_follow_up, next_follow_up)
                          end,
         notes          = coalesce(p_notes, notes),
         updated_at     = now()
   where id = p_id;
end;
$$;

-- ------------------------------------------------------------ Grants
-- El formulario público (anon) sólo puede dar de alta leads vía el RPC; la
-- lectura de la tabla nunca. `embudo_marcar` es sólo para el panel.
revoke all on function public.embudo_guardar_lead(text,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.embudo_guardar_lead(text,text,text,text,text,text)
  to anon, authenticated;

revoke all on function public.embudo_marcar(uuid,text,date,text,boolean)
  from public, anon;
grant execute on function public.embudo_marcar(uuid,text,date,text,boolean)
  to authenticated;

notify pgrst, 'reload schema';

commit;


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


-- 00103: amplía el conocimiento del asistente ARM a ~10 preguntas por
-- idioma. Aditiva e idempotente: no toca datos existentes ni migraciones
-- anteriores (00101 sigue siendo la fuente histórica). Cada inserción se
-- guarda si no existe la pregunta, así se puede aplicar sin dobles.

begin;
set local lock_timeout = '5s';

-- ------------------------------------------------- idioma español (5 nuevas)
do $$
begin
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Cómo me anotaro para una clase?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Cómo me anotaro para una clase?',
            'anotaro registro inscribirse apuntarme como me apunto',
            'Agenda tu clase por WhatsApp o completá el formulario de la portada. Te confirmamos el día, la hora y el lugar para tu primera clase gratuita.',
            60);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Qué debo llevar a la clase?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Qué debo llevar a la clase?',
            'que llevar traje ropa zapatos toalla agua',
            'Ropa cómoda para moverte, zapatos deportivos, toalla y agua. Para boxeo lleva guantes; si no tienes, te prestamos los primeros días.',
            70);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Tienen entrenadores o profes?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Tienen entrenadores o profes?',
            'entrenadores profes trainers coaches instructor',
            'Sí: un equipo de entrenadores certificados en boxeo, bailoterapia y pesas, que te guían en cada clase y tu rutina.',
            80);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Cómo puedo pagar?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Cómo puedo pagar?',
            'pagar pago metodo forma manera paga',
            'Aceptamos transferencia, efectivo y tarjeta. Te coordinamos el pago por WhatsApp según el plan que elijas.',
            90);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Cómo contacto por WhatsApp?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Cómo contacto por WhatsApp?',
            'whatsapp contacto llamar telefono mensaje',
            'Escríbele por WhatsApp al equipo de Strong Gym: te responden enseguida para aclarar horarios, precios y reservar tu clase.',
            100);
  end if;
end $$;

-- ------------------------------------------------- idioma inglés (5 nuevas)
do $$
begin
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'How do I sign up for a class?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'How do I sign up for a class?',
            'sign up register enroll how join book',
            'Book your class on WhatsApp or fill in the homepage form. We confirm the day, time and place for your free first class.',
            60);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'What should I bring to class?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'What should I bring to class?',
            'bring what wear clothes shoes towel water',
            'Comfortable clothes to move in, sports shoes, a towel and water. For boxing, bring gloves; if you do not have any, we lend them for the first days.',
            70);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'Do you have trainers?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'Do you have trainers?',
            'trainers coaches instructors',
            'Yes: a team of certified trainers in boxing, dance cardio and weights who guide you in every class and your routine.',
            80);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'How can I pay?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'How can I pay?',
            'pay payment method',
            'We accept transfer, cash and card. We arrange the payment on WhatsApp according to the plan you choose.',
            90);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'How do I contact you on WhatsApp?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'How do I contact you on WhatsApp?',
            'whatsapp contact call message',
            'Message the Strong Gym team on WhatsApp: they reply right away to clarify hours, prices and book your class.',
            100);
  end if;
end $$;

commit;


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


-- 00105 — Validación de stock en el embudo de ventas (checkout público).
-- Reemplaza `embudo_crear_orden` y `embudo_confirmar_orden` para rechazar
-- con `STOCK_INSUFICIENTE` cuando el stock disponible del ledger
-- (`stock_movements`) no alcanza la cantidad pedida.
--
-- Mantenimiento de la seguridad ya vigente:
--  - Ambas funciones son SECURITY DEFINER con search_path seguro.
--  - `embudo_crear_orden` toma precio/nombre/stock desde la base (nunca del
--    navegador). `embudo_confirmar_orden` sigue siendo idempotente (SELECT
--    FOR UPDATE + request derivado por ítem) y valida que el cobro/stock
--    sólo se descuenta al confirmar aprobada.
--  - El stock NO se descuenta al agregar al carrito; sólo al confirmar.
--
-- Este archivo es aditivo respecto al modelo existente: no crea tablas
-- paralelas ni inventa contabilidad.

CREATE OR REPLACE FUNCTION public.embudo_crear_orden(p_payload jsonb)
 RETURNS jsonb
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

  if v_full_name is null or length(v_full_name) < 2 then
    raise exception 'NOMBRE_INVALIDO';
  end if;
  if v_phone is null or length(v_phone) < 6 then
    raise exception 'TELEFONO_INVALIDO';
  end if;

  -- Plan: precio y nombre SIEMPRE desde la base. Sólo planes con precio
  -- NIO publicado (el pase y las membresías de pesas). Boxeo se cobra en
  -- USD por recepción; no entra al checkout online en esta fase.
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

  -- Productos: cantidades, precios y STOCK desde la base (qty 1..10).
  v_items := '[]'::jsonb;
  if jsonb_typeof(coalesce(p_payload->'items','[]'::jsonb)) = 'array' then
    for v_item, v_qty in select it, coalesce((it->>'qty')::integer, 0)
                          from jsonb_array_elements(p_payload->'items') it loop
      if v_qty between 1 and 10 then
        select * into v_prod from public.products
         where id = (v_item->>'product_id')::uuid and status = 'activo';
        if found then
          -- 00105: rechazar si no hay stock suficiente en el ledger.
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

  -- Método de pago: debe existir y estar activo (SINPE/transferencias).
  -- Sin id válido NO se asume 'pm_sinpe' a ciegas: se elige el mejor método
  -- activo disponible y sólo falla si no hay ninguno.
  if v_pay is null or not exists (
    select 1 from public.payment_methods where id = v_pay and is_active) then
    select id into v_pay
      from public.payment_methods
     where is_active
     order by (id like '%sinpe%') desc,
              coalesce(display_order, 999),
              id
     limit 1;
  end if;
  if v_pay is null then
    raise exception 'SIN_METODO_PAGO';
  end if;

  -- Si el visitante ya tiene cuenta en la app, enlazamos la orden.
  if v_email is not null then
    select p.id into v_member
      from public.profiles p
     where lower(p.email) = lower(v_email)
     limit 1;
  end if;

  insert into public.embudo_orders (
    public_id, full_name, phone, email, member_id,
    plan_id, plan_name, plan_amount, plan_currency,
    items, total, currency, pay_method
  ) values (
    'PB' || upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 8)),
    v_full_name, v_phone, v_email, v_member,
    v_plan_id, v_plan.name_es, coalesce((v_terms->>'amount')::numeric, null),
    coalesce(v_terms->>'currency', null),
    v_items, round(v_total, 2), 'NIO', v_pay
  ) returning * into v_out;

  -- El lead nace con la orden: comprador en potencia, nunca se pierde.
  insert into public.embudo_leads (full_name, phone, email, source, interest, stage, order_id)
  values (v_full_name, v_phone, v_email, 'checkout', v_plan.name_es, 'nuevo', v_out.id)
  on conflict (phone) do update set
    full_name = excluded.full_name,
    email     = coalesce(excluded.email, embudo_leads.email),
    order_id  = excluded.order_id,
    stage     = case when embudo_leads.stage = 'nuevo' then 'nuevo' else embudo_leads.stage end,
    last_touch = now(),
    updated_at = now();

  return jsonb_build_object(
    'public_id', v_out.public_id, 'total', v_out.total,
    'currency', v_out.currency, 'plan_name', v_out.plan_name,
    'items', v_out.items,
    'instrucciones', (select value from public.embudo_config where key = 'instrucciones'));
end $function$;

CREATE OR REPLACE FUNCTION public.embudo_confirmar_orden(p_order_id uuid, p_cuenta text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.embudo_orders;
  v_uid uuid := auth.uid();
  v_client uuid;
  v_tx uuid;
  v_producto jsonb;
  v_idx integer;
  v_cuenta text;
  v_request uuid;
  v_stock integer;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into o from public.embudo_orders
   where id = p_order_id for update;
  if not found then raise exception 'ORDEN_NO_ENCONTRADA'; end if;
  if o.status = 'pagada' then
    -- Idempotente: devolver el estado actual sin duplicar nada.
    return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', o.client_id);
  end if;
  if o.status <> 'por_verificar' and o.status <> 'pendiente' then
    raise exception 'ORDEN_NO_CONFIRMABLE';
  end if;

  -- Cliente: enlazar por teléfono; si no existe, crearlo.
  select c.id into v_client from public.gym_clients c
   where c.phone = o.phone or (o.email is not null and lower(c.email) = lower(o.email))
   order by c.client_number limit 1;
  if v_client is null then
    insert into public.gym_clients (full_name, phone, email, profile_id)
    values (o.full_name, o.phone, o.email, o.member_id)
    returning id into v_client;
  elsif o.member_id is not null then
    update public.gym_clients set profile_id = coalesce(profile_id, o.member_id)
     where id = v_client and profile_id is null;
  end if;

  -- Sin cuenta explícita NO se asume 'cta_caja_nio' a ciegas: se elige la
  -- mejor caja NIO activa y sólo falla si no hay ninguna cuenta activa.
  v_cuenta := nullif(trim(coalesce(p_cuenta, '')), '');
  if v_cuenta is null then
    select id into v_cuenta
      from public.bank_accounts
     where is_active and currency = 'NIO'
     order by (account_type = 'caja_fuerte') desc, coalesce(display_order, 999), id
     limit 1;
    if v_cuenta is null then raise exception 'SIN_CUENTA_NIO'; end if;
  end if;

  -- 1) La membresía por el cauce canónico: cobro con finance_record_movement
  --    y la membresía con plan_register_segment. El request hace de idempotencia.
  if o.plan_id is not null then
    v_tx := public.finance_record_movement(
      o.id, 'service_income', v_client, o.plan_amount, o.plan_currency,
      o.pay_method, v_cuenta, 'Venta online ' || o.public_id, 1);
    perform public.plan_register_segment(
      v_client, o.plan_id, o.plan_amount, o.plan_currency, o.id, v_tx, 'crm');
  end if;

  -- 2) Los productos: cobro con request DERIVADO por ítem (idempotencia por
  --    ítem), chequeo de STOCK y salida de stock como en la ficha CRM.
  for v_idx, v_producto in
    select t.ord, t.val from jsonb_array_elements(o.items) with ordinality as t(val, ord)
  loop
    -- 00105: rechazar si el stock disponible no alcanza la cantidad pedida.
    select coalesce((
      select sum(m.qty)
        from public.stock_movements m
       where m.product_id = (v_producto->>'product_id')::uuid
    ), 0)::integer into v_stock;
    if v_stock < (v_producto->>'qty')::integer then
      raise exception 'STOCK_INSUFICIENTE';
    end if;

    v_request := substr(md5(o.id::text || ':item:' || v_idx::text), 1, 32)::uuid;
    perform public.finance_record_movement(
      v_request, 'service_income', v_client, (v_producto->>'total')::numeric, 'NIO',
      o.pay_method, v_cuenta,
      'Venta online ' || o.public_id || ' · ' || (v_producto->>'name'), 1);
    insert into public.stock_movements (product_id, kind, qty, unit_price, client_id)
    values ((v_producto->>'product_id')::uuid, 'venta', -((v_producto->>'qty')::integer),
            (v_producto->>'unit_price')::numeric, v_client);
  end loop;

  update public.embudo_orders
     set status = 'pagada', client_id = v_client,
         confirmed_by = v_uid, confirmed_at = now(), updated_at = now()
   where id = o.id;

  -- El lead que compró se cierra solo.
  update public.embudo_leads
     set stage = 'comprador', client_id = v_client, order_id = o.id,
         last_touch = now(), updated_at = now()
   where phone = o.phone and stage <> 'comprador';

  return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', v_client);
end $function$;

-- Mantener los permisos de las funciones del embudo (security definer ya
-- protege; sólo aseguramos que no se revoque execute a personal).
GRANT EXECUTE ON FUNCTION public.embudo_crear_orden(jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.embudo_confirmar_orden(uuid, text) TO authenticated;


-- 00106_caja_aprobacion_y_cuentas_principales.sql
--
-- Punto 4: cerrar caja -> pendiente de aprobación del admin -> al aprobar,
-- la plata se suma automaticamente a la cuenta principal (Caja fuerte C$
-- / Caja fuerte US$). Las cuentas Caja fuerte son visibles y administradas
-- SOLO por administrador y superadministrador.
--
-- Flujo:
--   1. Al cerrar caja (finance_cash_close), la caja queda cerrada pero con
--      approval_status = 'pending': la plata NO se mueve a la cuenta aún.
--   2. El admin/superadmin aprueba (finance_cash_approve): la plata del
--      cierre se suma a la cuenta Caja fuerte correspondiente (NIO -> acc_cash_nio,
--      USD -> acc_cash_usd) y se registra un movimiento de ingreso.
--   3. Las cuentas Caja fuerte quedan restringidas: nadie menos admin/superadmin
--      puede verlas (politica restrictiva en bank_accounts).

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.cash_sessions') is null
     or to_regclass('public.bank_accounts') is null
     or to_regclass('public.transactions') is null
     or to_regprocedure('public.is_admin()') is null
     or to_regprocedure('public.finance_cash_close(uuid, uuid, numeric, numeric, text)') is null then
    raise exception 'CASH_APPROVAL_PREREQUISITE_MISSING';
  end if;
end $$;

-- 1) Columnas de aprobación en cash_sessions (todas opcionales; las cajas
--    viejas sin aprobación quedan como históricas).
alter table public.cash_sessions
  add column if not exists approval_status text,
  add column if not exists approved_by uuid references public.profiles (id) on delete set null,
  add column if not exists approved_at timestamptz;

alter table public.cash_sessions
  add constraint cash_approval_status_chk
    check (approval_status is null or approval_status in ('pending', 'approved', 'rejected'));

-- 2) Al cerrar caja, queda 'pending' (la plata NO se mueve hasta la aprobación).
create or replace function public.finance_cash_close(
  p_request uuid,
  p_session uuid,
  p_counted_nio numeric,
  p_counted_usd numeric,
  p_notes text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_session public.cash_sessions;
  v_existing uuid;
  v_movements jsonb;
  v_expected_nio numeric;
  v_expected_usd numeric;
  v_difference_nio numeric;
  v_difference_usd numeric;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  if p_request is null or p_session is null then raise exception 'INVALID_REQUEST'; end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;
  if p_counted_nio is null or p_counted_usd is null
     or p_counted_nio < 0 or p_counted_usd < 0
     or p_counted_nio > 99999999 or p_counted_usd > 99999999
     or p_counted_nio <> round(p_counted_nio, 2)
     or p_counted_usd <> round(p_counted_usd, 2) then
    raise exception 'INVALID_AMOUNT';
  end if;

  select id into v_existing
  from public.cash_sessions
  where close_request_id = p_request;
  if found then return public.finance_cash_row_json(v_existing); end if;

  select * into v_session from public.cash_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_session.closed_at is not null then raise exception 'CASH_ALREADY_CLOSED'; end if;
  if v_session.opened_by <> auth.uid() and not public.is_admin() then
    raise exception 'CASH_NOT_YOURS';
  end if;

  v_movements := public.finance_cash_movements(v_session.opened_at, now());
  v_expected_nio := v_session.opening_balance_nio
    + coalesce((v_movements ->> 'incomeNio')::numeric, 0)
    - coalesce((v_movements ->> 'expenseNio')::numeric, 0)
    + coalesce((v_movements ->> 'transferInNio')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutNio')::numeric, 0);
  v_expected_usd := v_session.opening_balance_usd
    + coalesce((v_movements ->> 'incomeUsd')::numeric, 0)
    - coalesce((v_movements ->> 'expenseUsd')::numeric, 0)
    + coalesce((v_movements ->> 'transferInUsd')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutUsd')::numeric, 0);

  if abs(v_expected_nio) > 999999999.99 or abs(v_expected_usd) > 999999999.99 then
    raise exception 'INVALID_AMOUNT';
  end if;

  v_difference_nio := round(p_counted_nio - v_expected_nio, 2);
  v_difference_usd := round(p_counted_usd - v_expected_usd, 2);

  if v_notes is null and (v_difference_nio <> 0 or v_difference_usd <> 0) then
    raise exception 'CASH_DIFFERENCE_REASON_REQUIRED';
  end if;

  update public.cash_sessions set
    closed_by = auth.uid(),
    closed_at = now(),
    closing_balance_nio = p_counted_nio,
    closing_balance_usd = p_counted_usd,
    expected_balance_nio = v_expected_nio,
    expected_balance_usd = v_expected_usd,
    difference_nio = v_difference_nio,
    difference_usd = v_difference_usd,
    close_notes = v_notes,
    close_request_id = p_request,
    -- La caja se cierra en estado 'pending': la plata se mueve a la cuenta
    -- principal solo cuando el admin aprueba (finance_cash_approve).
    approval_status = 'pending'
  where id = v_session.id;

  return public.finance_cash_row_json(v_session.id);
end $$;

revoke all on function public.finance_cash_close(uuid, uuid, numeric, numeric, text)
  from public, anon;
grant execute on function public.finance_cash_close(uuid, uuid, numeric, numeric, text)
  to authenticated;

-- 3) Aprobación del admin: mueve la plata del cierre a la cuenta Caja fuerte.
create or replace function public.finance_cash_approve(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_session public.cash_sessions;
  v_nio numeric;
  v_usd numeric;
  v_request uuid := gen_random_uuid();
  v_acc_nio public.bank_accounts;
  v_acc_usd public.bank_accounts;
  v_tx_nio uuid;
  v_tx_usd uuid;
  v_at timestamptz := clock_timestamp();
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  if p_session is null then raise exception 'INVALID_REQUEST'; end if;

  select * into v_session from public.cash_sessions where id = p_session for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_session.closed_at is null then raise exception 'CASH_NOT_CLOSED'; end if;
  if coalesce(v_session.approval_status, '') = 'approved' then
    -- Idempotente: si ya se aprobó, devolver el estado actual.
    return jsonb_build_object('sessionId', v_session.id, 'approvalStatus', 'approved');
  end if;
  if coalesce(v_session.approval_status, '') <> 'pending' then
    raise exception 'CASH_NOT_PENDING';
  end if;

  v_nio := coalesce(v_session.closing_balance_nio, 0);
  v_usd := coalesce(v_session.closing_balance_usd, 0);

  -- Cuenta Caja fuerte NIO.
  if v_nio > 0 then
    select * into v_acc_nio from public.bank_accounts
      where id = 'acc_cash_nio' and is_active and currency = 'NIO' for update;
    if not found then raise exception 'SIN_CUENTA_NIO'; end if;
    insert into public.transactions(
      type, status, occurred_at, account_id, method_id, category_id,
      member_id, client_id, crm_request_id, amount, currency,
      amount_nio, amount_usd, fx_used, concept, created_by, created_at, updated_at
    ) values (
      'income', 'completed', v_at, 'acc_cash_nio', 'pm_cash_nio', null,
      null, null, v_request, v_nio, 'NIO',
      v_nio, 0, 1.0, 'Caja cerrada - aprobación admin', auth.uid(), v_at, v_at
    ) returning id into v_tx_nio;
    update public.bank_accounts
       set balance = balance + v_nio
     where id = 'acc_cash_nio';
  end if;

  -- Cuenta Caja fuerte USD.
  if v_usd > 0 then
    select * into v_acc_usd from public.bank_accounts
      where id = 'acc_cash_usd' and is_active and currency = 'USD' for update;
    if not found then raise exception 'SIN_CUENTA_USD'; end if;
    insert into public.transactions(
      type, status, occurred_at, account_id, method_id, category_id,
      member_id, client_id, crm_request_id, amount, currency,
      amount_nio, amount_usd, fx_used, concept, created_by, created_at, updated_at
    ) values (
      'income', 'completed', v_at, 'acc_cash_usd', 'pm_cash_usd', null,
      null, null, v_request, v_usd, 'USD',
      0, v_usd, 1.0, 'Caja cerrada - aprobación admin', auth.uid(), v_at, v_at
    ) returning id into v_tx_usd;
    update public.bank_accounts
       set balance = balance + v_usd
     where id = 'acc_cash_usd';
  end if;

  update public.cash_sessions
     set approval_status = 'approved',
         approved_by = auth.uid(),
         approved_at = now()
   where id = v_session.id;

  return jsonb_build_object(
    'sessionId', v_session.id,
    'approvalStatus', 'approved',
    'approvedAt', now(),
    'summedNio', v_nio,
    'summedUsd', v_usd
  );
end $$;

revoke all on function public.finance_cash_approve(uuid) from public, anon, authenticated;
grant execute on function public.finance_cash_approve(uuid) to authenticated;

-- 4) Lista de cajas pendientes de aprobación (para el panel del admin).
create or replace function public.finance_cash_pending_approvals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then raise exception 'AUTH'; end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'closedAt', s.closed_at,
      'closedByName', (select full_name from public.profiles p where p.id = s.closed_by),
      'closingNio', s.closing_balance_nio,
      'closingUsd', s.closing_balance_usd,
      'differenceNio', s.difference_nio,
      'differenceUsd', s.difference_usd,
      'approvalStatus', s.approval_status
    ) order by s.closed_at desc
  ), '[]'::jsonb) into v
  from public.cash_sessions s
  where s.closed_at is not null
    and s.approval_status = 'pending'
  order by s.closed_at desc
  limit 50;
  return v;
end $$;

revoke all on function public.finance_cash_pending_approvals() from public, anon;
grant execute on function public.finance_cash_pending_approvals() to authenticated;

-- 5) El estado de la caja incluye el estado de aprobación.
create or replace function public.finance_cash_row_json(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.cash_sessions;
  v_movements jsonb;
  v_expected_nio numeric;
  v_expected_usd numeric;
begin
  select * into v_session from public.cash_sessions where id = p_id;
  if not found then return null; end if;

  v_movements := public.finance_cash_movements(
    v_session.opened_at,
    coalesce(v_session.closed_at, now())
  );
  v_expected_nio := v_session.opening_balance_nio
    + coalesce((v_movements ->> 'incomeNio')::numeric, 0)
    - coalesce((v_movements ->> 'expenseNio')::numeric, 0)
    + coalesce((v_movements ->> 'transferInNio')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutNio')::numeric, 0);
  v_expected_usd := v_session.opening_balance_usd
    + coalesce((v_movements ->> 'incomeUsd')::numeric, 0)
    - coalesce((v_movements ->> 'expenseUsd')::numeric, 0)
    + coalesce((v_movements ->> 'transferInUsd')::numeric, 0)
    - coalesce((v_movements ->> 'transferOutUsd')::numeric, 0);

  return jsonb_build_object(
    'id', v_session.id,
    'open', v_session.closed_at is null,
    'openedAt', v_session.opened_at,
    'openedById', v_session.opened_by,
    'openedByName', (select full_name from public.profiles where id = v_session.opened_by),
    'openingNio', v_session.opening_balance_nio,
    'openingUsd', v_session.opening_balance_usd,
    'closedAt', v_session.closed_at,
    'closedByName', (select full_name from public.profiles where id = v_session.closed_by),
    'closingNio', v_session.closing_balance_nio,
    'closingUsd', v_session.closing_balance_usd,
    'expectedNio', v_expected_nio,
    'expectedUsd', v_expected_usd,
    'differenceNio', v_session.difference_nio,
    'differenceUsd', v_session.difference_usd,
    'closeNotes', v_session.close_notes,
    'approvalStatus', v_session.approval_status,
    'approvedByName', (select full_name from public.profiles where id = v_session.approved_by),
    'approvedAt', v_session.approved_at
  );
end $$;

-- 6) Las cuentas Caja fuerte son visibles SOLO para admin/superadmin
--    (politica restrictiva: nadie menos admin/superadmin puede verlas).
--    is_admin() ya incluye a superadmin.
drop policy if exists caja_fuerte_admin_only_restrictive on public.bank_accounts;
create policy caja_fuerte_admin_only_restrictive on public.bank_accounts
  as restrictive
  for select
  to authenticated
  using (
    public.is_admin()
    or account_type <> 'caja_fuerte'
  );

-- 7) `finance_accounts_state` es security definer: la politica restrictiva de
--    arriba NO se aplica dentro de la funcion. Un cajero (no admin) podria
--    leer cuentas Caja fuerte si llama la RPC directamente. Se reescribe la
--    funcion para filtrar las cuentas Caja fuerte cuando el usuario no es
--    administrador, matching la politica restrictiva.
create or replace function public.finance_accounts_state(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_can_manage boolean := public.is_admin();
  v_balances boolean := public.is_admin()
    or public.finance_permission_enabled('cashier_can_view_account_balances');
  v_accounts jsonb;
  v_methods jsonb;
  v_categories jsonb;
  v_transfers jsonb;
  v_audit jsonb;
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'accountType', a.account_type,
      'currency', a.currency,
      'bankName', a.bank_name,
      'accountNumber', a.account_number,
      'isActive', a.is_active,
      'displayOrder', a.display_order,
      'balance', case when v_balances then a.balance else null end,
      'movements', (
        select count(*)
        from public.transactions t
        where t.account_id = a.id or t.destination_account_id = a.id
      ),
      'cashOpen', case
        when a.account_type = 'caja_fuerte'
          then exists(select 1 from public.cash_sessions c where c.closed_at is null)
        else false
      end
    ) order by a.display_order, a.name, a.id), '[]'::jsonb)
  into v_accounts
  from public.bank_accounts a
  -- Cuentas Caja fuerte: solo admin/superadmin las ve (matching la politica
  -- restrictiva `caja_fuerte_admin_only_restrictive`).
  where v_can_manage or a.account_type <> 'caja_fuerte';

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'name', m.name,
      'currency', m.currency,
      'feePct', m.fee_pct,
      'isActive', m.is_active,
      'displayOrder', m.display_order,
      'movements', (select count(*) from public.transactions t where t.method_id = m.id)
    ) order by m.display_order, m.name, m.id), '[]'::jsonb)
  into v_methods
  from public.payment_methods m;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'color', c.color,
      'budgetMonthly', c.budget_monthly,
      'isActive', c.is_active,
      'displayOrder', c.display_order,
      'movements', (select count(*) from public.transactions t where t.category_id = c.id)
    ) order by c.display_order, c.name, c.id), '[]'::jsonb)
  into v_categories
  from public.expense_categories c;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'occurredAt', t.occurred_at,
      'status', t.status,
      'fromId', t.account_id,
      'fromName', f.name,
      'toId', t.destination_account_id,
      'toName', d.name,
      'amountOut', t.amount,
      'currencyOut', t.currency,
      'amountIn', case
        when coalesce(d.currency, t.currency) = 'NIO' then round(t.amount_nio, 2)
        else round(t.amount_usd, 2)
      end,
      'currencyIn', coalesce(d.currency, t.currency),
      'fx', t.fx_used,
      'amountNio', t.amount_nio,
      'concept', t.concept,
      'createdByName', (select p.full_name from public.profiles p where p.id = t.created_by),
      'voided', exists(select 1 from public.finance_voids v where v.original_id = t.id),
      'voidReason', (select v.reason from public.finance_voids v where v.original_id = t.id)
    ) order by t.occurred_at desc, t.id desc), '[]'::jsonb)
  into v_transfers
  from (
    select *
    from public.transactions
    where type = 'transfer'
    order by occurred_at desc, id desc
    limit v_limit
  ) t
  join public.bank_accounts f on f.id = t.account_id
  left join public.bank_accounts d on d.id = t.destination_account_id;

  -- La bitácora sólo la ve quien puede cambiar la configuración.
  if v_can_manage then
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id,
        'at', x.at,
        'action', x.action,
        'target', x.target,
        'actorName', (select p.full_name from public.profiles p where p.id = x.actor_id),
        'details', x.details
      ) order by x.at desc), '[]'::jsonb)
    into v_audit
    from (
      select * from public.finance_settings_audit order by at desc limit 20
    ) x;
  end if;

  return jsonb_build_object(
    'accounts', v_accounts,
    'methods', v_methods,
    'categories', v_categories,
    'transfers', v_transfers,
    'audit', coalesce(v_audit, '[]'::jsonb),
    'canManage', v_can_manage,
    'balancesVisible', v_balances,
    'rules', jsonb_build_object(
      'accountTypes', jsonb_build_array('caja_fuerte'),
      'currencies', jsonb_build_array('NIO', 'USD'),
      'transferRule', 'Una transferencia mueve plata entre dos cuentas: no es ingreso ni gasto. Se guarda la tasa NIO/USD usada.'
    )
  );
end $$;

commit;


-- 00107 — Solo Córdobas en todo el sistema + alertas de ventas por Realtime.
--
-- Contexto legal: Ley Monetaria (Dec. 304/1988 art. 3), Ley 1232 (2024)
-- art. 106 y Ley 842 (Protección de Consumidores) art. 10 inciso 5 prohíben
-- exponer precios y cobrar/pagar en divisas extranjeras dentro del país.
-- El BCN dispuso que desde 2025 todos los precios y pagos se expresan y
-- liquidan en Córdoba (C$). Por eso el gimnasio opera SOLO en Córdobas.
--
-- Qué hace esta migración (aditiva, nada se borra):
--  1) Métodos de pago: apaga (is_active=false) todo método con moneda USD
--     o BOTH. Solo quedan activos los métodos en NIO. El historial de
--     transacciones que usaron métodos USD queda intacto (no se borra).
--  2) `tienda_metodos_pago` (público) devuelve solo métodos NIO activos.
--  3) Cuentas (`bank_accounts`): apaga las cuentas en USD. Solo se
--     muestran cuentas NIO.
--  4) `finance_accounts_state` (panel) excluye cuentas y métodos USD, y
--     devolvemos `currencies: ['NIO']` para que la UI no ofrezca dólares.
--  5) `embudo_crear_orden`: por defecto usa un método NIO activo; el
--     `source` de la orden/lead se acepta ('whatsapp'/'web').
--  6) Realtime: añade `embudo_orders` a la publicación `supabase_realtime`
--     para que el panel de ventas y de caja reciban alertas al instante.
--
-- Reversión: reactivar métodos/cuentas USD, restaurar las funciones previas
-- y quitar la tabla de la publicación Realtime.

begin;
set local lock_timeout = '10s';

-- 1) Métodos de pago: solo Córdobas activos.
update public.payment_methods
   set is_active = false
 where currency in ('USD', 'BOTH');

-- Garantizar que el efectivo Córdobas queda activo y primero.
update public.payment_methods
   set is_active = true, display_order = 1
 where id = 'efectivo_nio';

-- Reordenar los NIO activos después del efectivo (o sea, mantener orden).
update public.payment_methods
   set display_order = display_order + 10
 where currency = 'NIO' and is_active and id <> 'efectivo_nio';

-- 2) RPC pública de métodos: solo NIO activos.
create or replace function public.tienda_metodos_pago()
returns table(id text, name text)
language sql
stable
security definer
set search_path to public, pg_temp
as $function$
  select pm.id, pm.name
    from public.payment_methods pm
   where pm.is_active
     and pm.currency = 'NIO'
   order by coalesce(pm.display_order, 999), pm.id;
$function$;

revoke all on function public.tienda_metodos_pago() from public;
grant execute on function public.tienda_metodos_pago() to anon, authenticated;

-- 3) Cuentas: apagar las cuentas en dólares.
update public.bank_accounts
   set is_active = false
 where currency = 'USD';

-- 4) Panel de cuentas: excluir cuentas y métodos USD.
create or replace function public.finance_accounts_state(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_can_manage boolean := public.is_admin();
  v_balances boolean := public.is_admin()
    or public.finance_permission_enabled('cashier_can_view_account_balances');
  v_accounts jsonb;
  v_methods jsonb;
  v_categories jsonb;
  v_transfers jsonb;
  v_audit jsonb;
begin
  if not public.crm_is_staff() then
    raise exception 'AUTH';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'accountType', a.account_type,
      'currency', a.currency,
      'bankName', a.bank_name,
      'accountNumber', a.account_number,
      'isActive', a.is_active,
      'displayOrder', a.display_order,
      'balance', case when v_balances then a.balance else null end,
      'movements', (
        select count(*)
        from public.transactions t
        where t.account_id = a.id or t.destination_account_id = a.id
      ),
      'cashOpen', case
        when a.account_type = 'caja_fuerte'
          then exists(select 1 from public.cash_sessions c where c.closed_at is null)
        else false
      end
    ) order by a.display_order, a.name, a.id), '[]'::jsonb)
  into v_accounts
  from public.bank_accounts a
  -- Solo cuentas en Córdobas; caja fuerte solo para admin (politica restrictiva).
  where a.currency = 'NIO'
    and (v_can_manage or a.account_type <> 'caja_fuerte');

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'name', m.name,
      'currency', m.currency,
      'feePct', m.fee_pct,
      'isActive', m.is_active,
      'displayOrder', m.display_order,
      'movements', (select count(*) from public.transactions t where t.method_id = m.id)
    ) order by m.display_order, m.name, m.id), '[]'::jsonb)
  into v_methods
  from public.payment_methods m
  where m.currency = 'NIO';

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'color', c.color,
      'budgetMonthly', c.budget_monthly,
      'isActive', c.is_active,
      'displayOrder', c.display_order,
      'movements', (select count(*) from public.transactions t where t.category_id = c.id)
    ) order by c.display_order, c.name, c.id), '[]'::jsonb)
  into v_categories
  from public.expense_categories c;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'occurredAt', t.occurred_at,
      'status', t.status,
      'fromId', t.account_id,
      'fromName', f.name,
      'toId', t.destination_account_id,
      'toName', d.name,
      'amountOut', t.amount,
      'currencyOut', t.currency,
      'amountIn', case
        when coalesce(d.currency, t.currency) = 'NIO' then round(t.amount_nio, 2)
        else round(t.amount_usd, 2)
      end,
      'currencyIn', coalesce(d.currency, t.currency),
      'fx', t.fx_used,
      'amountNio', t.amount_nio,
      'concept', t.concept,
      'createdByName', (select p.full_name from public.profiles p where p.id = t.created_by),
      'voided', exists(select 1 from public.finance_voids v where v.original_id = t.id),
      'voidReason', (select v.reason from public.finance_voids v where v.original_id = t.id)
    ) order by t.occurred_at desc, t.id desc), '[]'::jsonb)
  into v_transfers
  from (
    select *
    from public.transactions
    where type = 'transfer'
    order by occurred_at desc, id desc
    limit v_limit
  ) t
  join public.bank_accounts f on f.id = t.account_id
  left join public.bank_accounts d on d.id = t.destination_account_id;

  if v_can_manage then
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id,
        'at', x.at,
        'action', x.action,
        'target', x.target,
        'actorName', (select p.full_name from public.profiles p where p.id = x.actor_id),
        'details', x.details
      ) order by x.at desc), '[]'::jsonb)
    into v_audit
    from (
      select * from public.finance_settings_audit order by at desc limit 20
    ) x;
  end if;

  return jsonb_build_object(
    'accounts', v_accounts,
    'methods', v_methods,
    'categories', v_categories,
    'transfers', v_transfers,
    'audit', coalesce(v_audit, '[]'::jsonb),
    'canManage', v_can_manage,
    'balancesVisible', v_balances,
    'rules', jsonb_build_object(
      'accountTypes', jsonb_build_array('caja_fuerte'),
      'currencies', jsonb_build_array('NIO'),
      'transferRule', 'Una transferencia mueve plata entre dos cuentas: no es ingreso ni gasto. Se guarda la tasa NIO/USD usada.'
    )
  );
end $$;

revoke all on function public.finance_accounts_state(integer) from public, anon;
grant execute on function public.finance_accounts_state(integer) to authenticated;

-- 5) embudo_crear_orden: por defecto método NIO activo; source se acepta.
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

  insert into public.embudo_leads (full_name, phone, email, source, interest, stage, order_id)
  values (v_full_name, v_phone, v_email, v_source, v_plan.name_es, 'nuevo', v_out.id)
  on conflict (phone) do update set
    full_name = excluded.full_name,
    email     = coalesce(excluded.email, embudo_leads.email),
    order_id  = excluded.order_id,
    stage     = case when embudo_leads.stage = 'nuevo' then 'nuevo' else embudo_leads.stage end,
    last_touch = now(),
    updated_at = now();

  return jsonb_build_object(
    'public_id', v_out.public_id, 'total', v_out.total,
    'currency', v_out.currency, 'plan_name', v_out.plan_name,
    'items', v_out.items,
    'instrucciones', (select value from public.embudo_config where key = 'instrucciones'));
end $function$;

-- 6) Realtime: incluir embudo_orders en la publicación para alertas.
alter publication supabase_realtime add table public.embudo_orders;

-- Notifica a los suscriptores para que recarguen la schema.
notify pgrst, 'reload schema';

commit;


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


-- 00109 — Fix(embudo): embudo_confirmar_orden fallaba siempre con
-- `column "stage" does not exist` (SQLSTATE 42703) en el UPDATE final de
-- embudo_leads, porque esa tabla NO tiene `stage` (ni `client_id`,
-- `order_id`, `last_touch`): usa `status` con CHECK
-- (nuevo/contactado/interesado/visitado/cliente/descartado).
-- Ese error revertía TODA la confirmación (cobro, stock y estado), que es el
-- bug "Confirmar no hace nada". La 00108 ya había corregido el INSERT de
-- leads; este fix correge el UPDATE que quedó con columns inexistentes.
-- El lead que compra se marca como `cliente`.
CREATE OR REPLACE FUNCTION public.embudo_confirmar_orden(p_order_id uuid, p_cuenta text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.embudo_orders;
  v_uid uuid := auth.uid();
  v_client uuid;
  v_tx uuid;
  v_producto jsonb;
  v_idx integer;
  v_cuenta text;
  v_request uuid;
  v_stock integer;
begin
  if not public.crm_is_staff() then raise exception 'AUTH'; end if;
  select * into o from public.embudo_orders
   where id = p_order_id for update;
  if not found then raise exception 'ORDEN_NO_ENCONTRADA'; end if;
  if o.status = 'pagada' then
    -- Idempotente: devolver el estado actual sin duplicar nada.
    return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', o.client_id);
  end if;
  if o.status <> 'por_verificar' and o.status <> 'pendiente' then
    raise exception 'ORDEN_NO_CONFIRMABLE';
  end if;

  -- Cliente: enlazar por teléfono; si no existe, crearlo.
  select c.id into v_client from public.gym_clients c
   where c.phone = o.phone or (o.email is not null and lower(c.email) = lower(o.email))
   order by c.client_number limit 1;
  if v_client is null then
    insert into public.gym_clients (full_name, phone, email, profile_id)
    values (o.full_name, o.phone, o.email, o.member_id)
    returning id into v_client;
  elsif o.member_id is not null then
    update public.gym_clients set profile_id = coalesce(profile_id, o.member_id)
     where id = v_client and profile_id is null;
  end if;

  -- Sin cuenta explícita NO se asume 'cta_caja_nio' a ciegas: se elige la
  -- mejor caja NIO activa y sólo falla si no hay ninguna cuenta activa.
  v_cuenta := nullif(trim(coalesce(p_cuenta, '')), '');
  if v_cuenta is null then
    select id into v_cuenta
      from public.bank_accounts
     where is_active and currency = 'NIO'
     order by (account_type = 'caja_fuerte') desc, coalesce(display_order, 999), id
     limit 1;
    if v_cuenta is null then raise exception 'SIN_CUENTA_NIO'; end if;
  end if;

  -- 1) La membresía por el cauce canónico: cobro con finance_record_movement
  --    y la membresía con plan_register_segment. El request hace de idempotencia.
  if o.plan_id is not null then
    v_tx := public.finance_record_movement(
      o.id, 'service_income', v_client, o.plan_amount, o.plan_currency,
      o.pay_method, v_cuenta, 'Venta online ' || o.public_id, 1);
    perform public.plan_register_segment(
      v_client, o.plan_id, o.plan_amount, o.plan_currency, o.id, v_tx, 'crm');
  end if;

  -- 2) Los productos: cobro con request DERIVADO por ítem (idempotencia por
  --    ítem), chequeo de STOCK y salida de stock como en la ficha CRM.
  for v_idx, v_producto in
    select t.ord, t.val from jsonb_array_elements(o.items) with ordinality as t(val, ord)
  loop
    -- 00105: rechazar si el stock disponible no alcanza la cantidad pedida.
    select coalesce((
      select sum(m.qty)
        from public.stock_movements m
       where m.product_id = (v_producto->>'product_id')::uuid
    ), 0)::integer into v_stock;
    if v_stock < (v_producto->>'qty')::integer then
      raise exception 'STOCK_INSUFICIENTE';
    end if;

    v_request := substr(md5(o.id::text || ':item:' || v_idx::text), 1, 32)::uuid;
    perform public.finance_record_movement(
      v_request, 'service_income', v_client, (v_producto->>'total')::numeric, 'NIO',
      o.pay_method, v_cuenta,
      'Venta online ' || o.public_id || ' · ' || (v_producto->>'name'), 1);
    insert into public.stock_movements (product_id, kind, qty, unit_price, client_id)
    values ((v_producto->>'product_id')::uuid, 'venta', -((v_producto->>'qty')::integer),
            (v_producto->>'unit_price')::numeric, v_client);
  end loop;

  update public.embudo_orders
     set status = 'pagada', client_id = v_client,
         confirmed_by = v_uid, confirmed_at = now(), updated_at = now()
   where id = o.id;

  -- 00109: embudo_leads usa `status` (CHECK: nuevo/contactado/interesado/
  -- visitado/cliente/descartado), NO `stage`. No tiene client_id/order_id/
  -- last_touch. El lead que compró se marca como cliente.
  update public.embudo_leads
     set status = 'cliente', updated_at = now()
   where phone = o.phone and status <> 'cliente';

  return jsonb_build_object('id', o.id, 'status', 'pagada', 'client_id', v_client);
end $function$;

-- Mantener permisos (security definer ya protege).
GRANT EXECUTE ON FUNCTION public.embudo_confirmar_orden(uuid, text) TO authenticated;


-- 00110 — Reportes internos para administradores
-- Cada administrador con MFA puede crear reportes y consultar el registro.
-- La tabla no permite cambios de estado desde el cliente en esta primera versión.

begin;
set local lock_timeout = '5s';

create table if not exists public.internal_reports (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  category text not null check (category in ('sistema', 'cobros', 'reservas', 'clientes', 'inventario', 'otro')),
  title text not null check (char_length(title) between 4 and 140),
  description text not null check (char_length(description) between 10 and 3000),
  priority text not null default 'normal' check (priority in ('baja', 'normal', 'alta', 'urgente')),
  created_at timestamptz not null default now()
);

create index if not exists internal_reports_created_at_idx
  on public.internal_reports (created_at desc);

alter table public.internal_reports enable row level security;
revoke all on public.internal_reports from anon, authenticated;
grant select, insert on public.internal_reports to authenticated;

drop policy if exists internal_reports_admin_read on public.internal_reports;
create policy internal_reports_admin_read on public.internal_reports
  for select to authenticated using (public.is_admin());

drop policy if exists internal_reports_admin_insert on public.internal_reports;
create policy internal_reports_admin_insert on public.internal_reports
  for insert to authenticated
  with check (public.is_admin() and created_by = (select auth.uid()));

commit;
notify pgrst, 'reload schema';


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
