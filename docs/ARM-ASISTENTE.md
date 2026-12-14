# Asistente ARM (interno)

Chat de atención en la web pública del gimnasio, con bandeja de respuestas
en el panel. **No usa inteligencia artificial externa**: es un bot local,
determinista y configurable desde el panel; nunca inventa precios, horarios
ni datos de contacto.

## Cómo funciona

```
Visitante (web pública)                Panel (staff)
─────────────────────────              ─────────────────────────
burbuja → /api/arm (token uuid)        tab «Asistente» → bandeja
   │                                       │
   ├─ arm_enviar_visitante (freno/token)   ├─ arm_responder_staff
   ├─ cerebro local (knowledge.ts)         ├─ arm_cerrar_hilo / abrir
   │    └─ conocimiento de arm_knowledge   └─ arm_marcar_leida_staff
   └─ captura progresiva:
        teléfono  → arm_anotar_contacto
        nombre+telf → arm_vincular_contacto → embudo_leads (source 'asistente')
```

- **Widget** (`src/components/arm/`): sólo se monta en la web pública y
  **sólo si el canal `interno` está encendido**. Si está apagado, `GET
  /api/arm` responde `{ enabled: false }` y no aparece ni la burbuja.
- **Token por sesión**: uuid anónimo en `sessionStorage` (`arm-token`). Sin
  token válido no se lee ni se escribe nada; no permite enumerar hilos.
- **Cerebro** (`src/lib/arm/brain.ts` + `knowledge.ts`): coincide la pregunta
  con la base de conocimiento (palabras clave) y, si no hay respuesta
  configurada, usa el texto de reserva de `arm_settings`. Los precios y
  horarios salen sólo de lo que cargó un admin.
- **Captura progresiva**: se puede charlar sin datos; el lead nace únicamente
  cuando hay **nombre + teléfono válidos**, vía `arm_vincular_contacto`
  (idempotente por teléfono, `source='asistente'`).
- **Socio en línea**: si el hilo está vinculado a un usuario, el bot no
  responde ni captura; el equipo lo atiende desde la bandeja.
- **Minimizar** recuerda el cierre durante la sesión (`sessionStorage`
  `arm-min`), Esc cierra el panel y el foco entra al input al abrirlo.

## Permisos

| Acción | Quién | Dónde se valida |
| --- | --- | --- |
| Escribir al bot / leer el propio hilo | cualquiera (token de sesión) | RPCs con `grant` a `anon` |
| Bandeja (leer, responder, cerrar) | admin, caja, superadmin | API `/api/admin/arm` + `crm_is_staff()` en los RPC |
| Configuración (canal, conocimiento, textos) | **sólo admin/superadmin** | API `/api/admin/arm/config` + `is_admin()` en los RPC |

El entrenador (**trainer**) tiene panel pero **no** entra a la bandeja ni a
la configuración (`isFinanceRole` / `isAdminRole` lo cortan en la API).

## Configuración (tab «Asistente» del panel)

- **Canal de chat en la web**: interruptor de `arm_channels.interno`.
  Nace **apagado**; apagado = el widget no existe en la web.
  (`whatsapp` y `correo` están sembrados apagados para fases futuras.)
- **Preguntas y respuestas**: alta/baja/edición de `arm_knowledge`
  (idioma `es`/`en`, pregunta, palabras clave, respuesta, orden, visible).
- **Textos del asistente**: nombre, saludo, texto de reserva («sin
  respuesta») y horarios, en los dos idiomas (`arm_settings`).

## Endpoints

| Método | Ruta | Quién | Notas |
| --- | --- | --- | --- |
| GET | `/api/arm?token=&locale=` | público | estado del hilo propio; `leer=1` lo marca leído |
| POST | `/api/arm` | público | `{ token, text, locale, website? }` → `{ reply, contacto }`; honeypot + límite por IP (`publicForm`) + freno por token en el RPC |
| GET | `/api/admin/arm` · `?id=` | staff | lista de hilos / mensajes (y marca leído) |
| POST | `/api/admin/arm` | staff | `reply` · `close` · `reopen` · `read` |
| GET/POST | `/api/admin/arm/config` | admin | canales, conocimiento y textos |

Errores públicos: `400 TOKEN_INVALIDO`, `403 CANAL_APAGADO`, `422 INVALID`,
`429 RATE_LIMIT` (con `Retry-After`), `503 ARM_INDISPONIBLE`.

## Pruebas

- `scripts/test-arm-sql.mjs` (en `npm run test:sql`): 7 obligatorias de
  RLS/permisos + extras (bandeja, conocimiento, ajustes).
- `tests/arm-api.test.mjs` (en `npm run test:auth`): token, validación +
  honeypot + límite, canal apagado y respuesta sin PII, socio no capturado,
  sin enumeración.
- `tests/arm-widget.test.mjs` (en `npm run test:auth`): abrir/cerrar con
  `aria-expanded`, `motion-safe` + `prefers-reduced-motion`, conversación
  etiquetada, bandeja con contacto y respuesta manual.

## Despliegue

1. La migración `supabase/migrations/00101_asistente_interno.sql` se aplica
   **sólo con autorización explícita** (como el resto de migraciones de este
   proyecto); trae tablas, RPCs, grants y semillas (canal apagado).
2. En Vercel no hace falta configurar nada nuevo: las variables ya son las
   de Supabase (`NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`).
3. Para encender: panel → **Asistente → Configuración** → interruptor del
   canal. Apagar corta el widget y las escrituras al instante.
4. Rollback inmediato: apagar el canal (no requiere redeploy) o revertir la
   migración.

## Límites conocidos

- Sin IA: responde con lo cargado; fuera de eso, texto de reserva.
- Sin envío proactivo a WhatsApp (automatización cara): el canal `whatsapp`
  queda apagado hasta autorización.
- El límite público es 5 mensajes / 10 min por IP y 30 / hora por token.
