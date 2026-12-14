# Monitoreo Sentry → Vercel → Telegram sin n8n

## Costos y qué se instala

No se necesita n8n, Make, otro servidor ni software en tu computadora. El SDK de Sentry está instalado en este repositorio y una pequeña ruta protegida de la app, alojada junto con Strong Gym en Vercel, recibe el aviso y lo reenvía al Bot API oficial de Telegram. Telegram Bot API no cobra por enviar estos mensajes.

La ruta usa el Vercel donde la aplicación ya corre, así que no agrega otro proveedor ni suscripción. Aun así, no puedo prometer costo cero para siempre: Sentry y Vercel mantienen límites y condiciones de uso que pueden cambiar; el uso debe mantenerse dentro del plan que ya tienes. Sentry también limita cuánto puede registrar su plan gratuito.

## Qué queda instalado en el código

El SDK oficial `@sentry/nextjs` captura errores no manejados del navegador/servidor y errores de renderizado. En el navegador, además, se registran respuestas 5xx y fallos de red de llamadas a la API del mismo sitio, incluso cuando el botón muestra un mensaje y maneja la respuesta; no se lee ni se adjunta el cuerpo. Las rutas se agrupan con etiquetas acotadas (sin IDs ni parámetros) y se limita a un aviso por método/ruta/estado cada minuto para evitar ráfagas. Los errores 4xx esperados —por ejemplo, validación, falta de cupo o sesión— no generan alertas. Se mantiene captura explícita en algunas operaciones de reservas y checkout con fallos internos devueltos como respuestas manejadas.

Para proteger los datos, no se graban sesiones y se desactiva la recolección automática de cookies, encabezados, cuerpos de petición/respuesta, parámetros URL, datos de consultas y variables locales. El puente a Telegram transmite sólo título, ID, ocurrencias y enlace de Sentry; nunca manda la petición ni los datos del socio.

El puente notifica **incidencias** de Sentry cuando se crean, regresan o se reabren. No reenvía transacciones de rendimiento ni cada ocurrencia de una incidencia que Sentry ya agrupó; eso evita confundir una transacción de prueba con un error y reduce mensajes duplicados.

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

En Sentry abre **Organization Settings → Integrations → Custom Integrations** (el nombre del menú puede variar) y crea una **Internal Integration**. Configura la URL anterior y suscríbela a **issue webhooks**. La documentación oficial de Sentry describe los webhooks de issues como parte de la plataforma de integración; los webhooks de errores por evento sí son una función separada con planes superiores, pero no necesitamos activar esa opción. Al guardar, copia el **Client Secret** de la integración como `SENTRY_WEBHOOK_SECRET` en Vercel. El endpoint valida la firma HMAC del cuerpo original y el timestamp de Sentry.

Elige el recurso `issue`, que avisa de errores nuevos y cambios de estado. La ruta notifica acciones `created` y `unresolved` (incluye regresiones/reaperturas); ignora resoluciones y asignaciones para reducir ruido. No selecciones `error`: produciría eventos por cada ocurrencia y no hace falta para este flujo.

Si no aparece **Custom Integrations / Internal Integration** o Sentry no te permite guardar la suscripción de `issue`, detente y dime exactamente qué opciones ves. No pagues ni pegues secretos en una herramienta externa. La disponibilidad de esa función en tu organización se comprueba en el propio panel, no se puede inferir sólo por el aviso de un plan distinto.

## Paso 4: probarlo

Sentry no ofrece un botón general para enviar una entrega de prueba de webhook. Después de que el cambio de código esté desplegado y la integración esté guardada:

1. Comprueba que las variables de Vercel estén configuradas y que el deploy haya terminado.
2. En una Preview, genera un error de prueba nuevo para que llegue a **Sentry → Issues**. Evita probar con datos reales o información privada.
3. Verifica que llegue a Telegram un mensaje con el título, ID y enlace al issue.
4. Si el issue aparece en Sentry pero no llega a Telegram, revisa el deploy, la suscripción de `issue` y que las tres variables nuevas estén guardadas en el entorno correcto de Vercel. No compartas valores secretos ni el cuerpo completo del evento.

## Importante: límite del monitoreo de lógica de negocio

Sentry captura errores no manejados. Una operación que devuelve `{ ok: false }` sin lanzar una excepción no se detecta automáticamente; los flujos de negocio deben instrumentarse en el punto donde aparece el fallo inesperado. En esta primera integración ya se vigilan fallos inesperados de lectura/creación/cancelación de reservas y de creación de pedidos. Otros módulos se pueden incorporar después, uno por uno, sin mandar PII.
