# Alertas operativas y de control ($0/mes)

El sistema mantiene **tres canales completamente separados**:

| Mundo | Quién lo ve | Canal | Qué avisa |
| :--- | :--- | :--- | :--- |
| **1. Técnico (desarrollador)** | Carlos | Bot Telegram existente (`TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`) | Errores de código, Sentry, caídas. **No se toca ni se comparte.** |
| **2. Control del dueño** | Dueño / administración | Bot Telegram **nuevo** + grupo privado con **Temas (Topics)** | Pagos, entradas (incluidos socios con plan activo + conteo diario), pases del día, aperturas/cierres de caja (con aviso de faltante/sobrante), anulaciones y recordatorios cada 10 min si Caja no revisa. |
| **3. Operación en Caja** | Caja en turno (y admin con 2FA) | Banner rojo persistente dentro del panel (`/panel`) | Pedidos online, comprobantes informados, solicitudes de prueba/prospectos, mensajes de contacto, chats ARM y reservas online. Suena cada **60 s** y parpadea la pestaña hasta marcar **«Revisado»** (se guarda en base de datos quién atendió y cuánto tardó). |

> **Aislamiento:** Caja **nunca** usa Telegram ni ve las alertas de control del dueño, ni si ya se envió un recordatorio de 10 minutos, ni las alertas revisadas por otro turno. Entrenadores y socios no tienen acceso.

---

## 1. Crear el bot y el grupo privado con Temas (Dueño)

1. En Telegram abre **@BotFather** y envía `/newbot`.
   - Ponle un nombre claro (ej. `Strong Gym Control`) y un usuario terminado en `bot` (ej. `stronggym_control_bot`).
   - Guarda el **token** que entrega BotFather (`TELEGRAM_OWNER_BOT_TOKEN`).
   - *(Opcional)* Envía `/setprivacy` → elige el bot → `Disable`, así puedes leer los IDs de temas desde `getUpdates` sin fricción.
2. Crea un **grupo privado** en Telegram (solo tú y el dueño).
3. Entra a los ajustes del grupo (**Editar** → **Temas / Topics**) y **actívalo**.
4. Crea estos **3 temas**:
   - **Pagos** (cobros, planes, productos, abonos, pedidos online confirmados, gastos)
   - **Entradas** (check-in QR/manual con conteo del día, pases del día, asistencia a clases)
   - **Alertas** (apertura/cierre de caja con faltante o sobrante, aprobaciones, anulaciones, recordatorios de Caja sin revisar, y avisos neutrales de entrenamiento personal en turno laboral: entrada o edición de ficha de un socio personalizado durante el turno de su entrenador)
5. Agrega el bot nuevo como **administrador** del grupo (con permiso para enviar mensajes).
6. Escribe un mensaje de prueba dentro de **cada uno** de los 3 temas (por ejemplo: `hola`).
7. Abre en tu navegador (reemplazando `TU_TOKEN`):
   ```text
   https://api.telegram.org/botTU_TOKEN/getUpdates
   ```
   - Busca `"chat":{"id":-100...}` → ese número negativo completo (incluyendo `-100`) es `TELEGRAM_OWNER_CHAT_ID`.
   - En cada mensaje `hola`, busca `"message_thread_id":` (un número entero como `2`, `5`, `8`) → ese es el ID de ese tema.
   - *(Atajo alternativo)* Haz clic derecho sobre un mensaje dentro del tema → **Copiar enlace del mensaje**. Se verá como `https://t.me/c/1234567890/5/12`: el chat ID es `-1001234567890` y el tema es `5`.

---

## 2. Variables de entorno en Vercel (Production)

Agrega estas variables en **Vercel → Strong-Gym → Settings → Environment Variables** y vuelve a desplegar:

| Variable | Obligatoria | Descripción |
| :--- | :---: | :--- |
| `SUPABASE_SERVICE_ROLE_KEY` | Sí | Clave `service_role` de Supabase (solo servidor). Necesaria para guardar alertas de Caja, contar entradas diarias y ejecutar el cron. |
| `TELEGRAM_OWNER_BOT_TOKEN` | Sí (dueño) | Token del bot nuevo de BotFather. |
| `TELEGRAM_OWNER_CHAT_ID` | Sí (dueño) | ID del grupo privado con temas (empieza con `-100...`). |
| `TELEGRAM_OWNER_TOPIC_PAGOS` | Recomendada | `message_thread_id` del tema **Pagos**. |
| `TELEGRAM_OWNER_TOPIC_ENTRADAS` | Recomendada | `message_thread_id` del tema **Entradas**. |
| `TELEGRAM_OWNER_TOPIC_ALERTAS` | Recomendada | `message_thread_id` del tema **Alertas**. |
| `CRON_SECRET` | Sí (10 min) | Cadena aleatoria de al menos 32 caracteres (ej. `openssl rand -hex 32`). |

> Si dejas vacío un `TELEGRAM_OWNER_TOPIC_*`, los mensajes de esa categoría caen en el tema **General** del grupo (no se pierden).  
> Nunca reutilices `TELEGRAM_BOT_TOKEN` ni `TELEGRAM_CHAT_ID` aquí: el código tampoco hace fallback a esas variables.

---

## 3. Aplicar la migración de base de datos

Aplica `supabase/migrations/00122_alertas_operativas.sql` en Supabase (SQL Editor o CLI). Es **100 % idempotente** y no añade disparadores (`triggers`) a las tablas de finanzas.

---

## 4. Activar el recordatorio cada 10 minutos ($0/mes, sin gastar minutos de GitHub Actions)

El endpoint `POST` (o `GET`) `/api/cron/alerts-escalate` revisa si hay alertas online de Caja con **10 minutos o más** sin marcar como **«Revisado»** y envía **un solo mensaje agrupado** al tema **Alertas** del dueño cada 10 minutos hasta que alguien haga clic en **«Revisado»**.

### Opción A — `cron-job.org` (gratis, la más sencilla)

1. Crea una cuenta gratuita en [cron-job.org](https://cron-job.org) y pulsa **Create cronjob**.
2. **URL:** `https://strong-gym-gamma.vercel.app/api/cron/alerts-escalate`
3. **Schedule:** Every **10 minutes** *(en Advanced puedes limitar a horario del gimnasio, por ejemplo 6:00–22:00 hora `America/Managua`)*.
4. **Request method:** `POST`
5. **Headers** → agrega uno:
   - Key: `Authorization`
   - Value: `Bearer <TU_CRON_SECRET>`
6. **Save**.

### Opción B — Supabase `pg_cron` + `pg_net` (gratis, 100 % dentro de Supabase)

Ejecuta esto **una sola vez** en el **SQL Editor** de Supabase (reemplazando `TU_CRON_SECRET` por el mismo valor puesto en Vercel):

```sql
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Guarda el secreto en Supabase Vault (no queda en texto plano en cron.job).
select vault.create_secret('TU_CRON_SECRET', 'alerts_cron_secret');

select cron.schedule(
  'strong-gym-alerts-escalate',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://strong-gym-gamma.vercel.app/api/cron/alerts-escalate',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'alerts_cron_secret' limit 1)
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Para comprobarlo manualmente desde tu terminal:

```bash
curl -i -X POST https://strong-gym-gamma.vercel.app/api/cron/alerts-escalate \
  -H "Authorization: Bearer <TU_CRON_SECRET>"
```

Respuesta esperada sin pendientes: `{"ok":true,"checked":0,"escalated":0}`.
