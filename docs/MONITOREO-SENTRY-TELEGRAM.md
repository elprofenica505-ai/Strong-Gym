# Monitoreo Sentry → Vercel → Telegram sin n8n

## Costos y qué se instala

No se necesita n8n, Make, otro servidor ni software en tu computadora. El SDK de Sentry está instalado en este repositorio y una pequeña ruta protegida de la app, alojada junto con Strong Gym en Vercel, recibe el aviso y lo reenvía al Bot API oficial de Telegram. Telegram Bot API no cobra por enviar estos mensajes.

La ruta usa el Vercel donde la aplicación ya corre, así que no agrega otro proveedor ni suscripción. Aun así, no puedo prometer costo cero para siempre: Sentry y Vercel mantienen límites y condiciones de uso que pueden cambiar; el uso debe mantenerse dentro del plan que ya tienes. Sentry también limita cuánto puede registrar su plan gratuito.

## Qué queda instalado en el código

El SDK oficial `@sentry/nextjs` captura errores no manejados del navegador/servidor, errores de renderizado y algunos fallos operativos explícitos de reservas y creación de pedidos. Las reservas con cupo lleno, entradas inválidas, falta de stock y otros resultados esperados no generan alertas.

Para proteger los datos, no se graban sesiones y se desactiva la recolección automática de cookies, encabezados, cuerpos de petición/respuesta, parámetros URL, datos de consultas y variables locales. El puente a Telegram transmite sólo título, ID, ocurrencias y enlace de Sentry; nunca manda la petición ni los datos del socio.

## Paso 1: crear el proyecto Sentry

1. Entra a `sentry.io` y crea/inicia sesión en una organización.
2. Crea un proyecto seleccionando **Next.js**.
3. Copia el **DSN** y anota el slug de organización y de proyecto.
4. Crea un token de autenticación de organización con permisos mínimos para subir source maps. No compartas el token.

## Paso 2: configurar las variables de la aplicación en Vercel

En Vercel abre el proyecto Strong Gym → **Settings → Environment Variables**. Conserva las cuatro variables de Sentry que ya configuraste:

- `NEXT_PUBLIC_SENTRY_DSN`: DSN del proyecto (público, no es contraseña).
- `SENTRY_ORG`: slug de la organización.
- `SENTRY_PROJECT`: slug del proyecto.
- `SENTRY_AUTH_TOKEN`: token secreto usado durante el build para subir source maps y mostrar trazas legibles.

Agrega además estas tres variables para el puente de alertas; aplícalas a **Production**:

- `TELEGRAM_BOT_TOKEN`: token del bot que ya usas.
- `TELEGRAM_CHAT_ID`: chat que ya recibe los avisos.
- `SENTRY_WEBHOOK_SECRET`: Client Secret que Sentry muestra al crear la integración del paso 3.

Los tres valores nuevos son secretos: no uses prefijo `NEXT_PUBLIC_`, no los pongas en el repo y no los envíes por chat. Si no conservas el token de Telegram, recupéralo de tu registro seguro o renueva el token del bot desde BotFather; si lo renuevas, actualiza también el secreto de GitHub que ya usa la alerta manual.

## Paso 3: enlazar Sentry con el endpoint protegido

Después de integrar el PR en producción, la dirección receptora será:

`https://TU-DOMINIO/api/alerts/sentry`

En Sentry abre los ajustes de la organización y busca **Developer Settings / Integrations / Internal Integration** (el nombre del menú puede variar). Crea una integración interna con una suscripción de webhook para eventos de **issues** y configura la URL anterior. Sentry genera un **Client Secret**: copia ese valor como `SENTRY_WEBHOOK_SECRET` en Vercel. El endpoint verifica la firma HMAC de Sentry y rechaza mensajes sin firma válida o con más de cinco minutos de antigüedad.

Si Sentry permite elegir eventos, activa `issue` y deja que la ruta notifique sólo acciones de issue nuevo, regresión o reapertura. Resoluciones y cambios normales se ignoran para evitar ruido.

Si tu plan de Sentry no permite crear integraciones/webhooks, detente ahí y dime qué opciones aparecen. No pagues ni pegues el secreto en una herramienta externa: te propongo un fallback con comprobaciones programadas, aclarando que sería cada varios minutos y no en tiempo real.

## Paso 4: probarlo

1. Agrega/guarda las variables de Vercel y vuelve a desplegar para que estén disponibles.
2. Usa la opción **Test webhook** de Sentry, si está disponible. Si no, genera un error de prueba sólo en una Preview y comprueba que aparezca en **Sentry → Issues**.
3. Verifica que llegue a Telegram un mensaje con el título y enlace al issue.
4. Si el issue llega a Sentry pero no a Telegram, revisa el deployment y las variables de Vercel. No compartas valores secretos ni el cuerpo completo del evento.

## Importante: límite del monitoreo de lógica de negocio

Sentry captura errores no manejados. Una operación que devuelve `{ ok: false }` sin lanzar una excepción no se detecta automáticamente; los flujos de negocio deben instrumentarse en el punto donde aparece el fallo inesperado. En esta primera integración ya se vigilan fallos inesperados de lectura/creación/cancelación de reservas y de creación de pedidos. Otros módulos se pueden incorporar después, uno por uno, sin mandar PII.
