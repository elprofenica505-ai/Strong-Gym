# Errores de producción con Sentry y avisos por Telegram

## Qué queda instalado en el código

El SDK oficial `@sentry/nextjs` captura errores de navegador y servidor que llegan sin manejar, errores de renderizado del panel y fallos de petición que Next.js reporta. La captura de datos personales y la grabación de sesiones están desactivadas. El muestreo de rendimiento queda al 5%; los errores no se muestrean.

Sentry puede informar excepciones inesperadas; no puede deducir que una operación de negocio salió mal si el código devuelve una respuesta normal como `{ ok: false }`. Este cambio también registra fallos inesperados de lectura/creación/cancelación de reservas y errores inesperados al crear pedidos. Los casos esperados (por ejemplo, cupo lleno, datos inválidos, plan no disponible, falta de stock o cancelación voluntaria) no generan incidentes. Otros flujos deben marcarse explícitamente en el punto donde se detecta el fallo; no se deben enviar validaciones normales, credenciales incorrectas ni cancelaciones como incidentes.

## Herramientas y dónde se instalan

- **Sentry Cloud**: cuenta y proyecto web en `sentry.io`; no se instala en la computadora. El SDK se instala en este repositorio y se ejecuta con la aplicación Next.js en Vercel.
- **n8n Cloud**: flujo visual en `n8n.io`; no hace falta instalar un servidor. Recibe una notificación de Sentry y la convierte al formato que acepta el bot de Telegram.
- **Telegram**: se reutiliza el bot y chat existentes. El token del bot se guarda como credencial privada en n8n; no va en el código ni en el navegador.

## Paso 1: crear el proyecto Sentry

1. Entra a `sentry.io` y crea/inicia sesión en una organización.
2. Crea un proyecto seleccionando **Next.js**.
3. En la página de configuración del proyecto copia el **DSN**. Es una dirección pública de ingestión, no es una contraseña.
4. Anota el slug de la organización y el slug del proyecto. No compartas tokens de autenticación.

## Paso 2: añadir la configuración en Vercel

En Vercel abre el proyecto Strong Gym → **Settings → Environment Variables**. Agrega estas variables, como mínimo en **Production** (y también en Preview si quieres observar las previsualizaciones):

- `NEXT_PUBLIC_SENTRY_DSN`: el DSN del paso anterior.
- `SENTRY_ORG`: slug de la organización.
- `SENTRY_PROJECT`: slug del proyecto.
- `SENTRY_AUTH_TOKEN`: token de organización de Sentry con permisos mínimos para crear releases y subir source maps. Guárdalo como secreto; sólo se usa al compilar.

No pongas `SENTRY_AUTH_TOKEN` con prefijo `NEXT_PUBLIC_`. No pegues el token en el repositorio ni en Telegram. Cuando agregues/cambies variables en Vercel, hace falta un nuevo deployment para que la aplicación las lea.

El DSN permite enviar eventos. El token de autenticación permite a la compilación asociar source maps para que las trazas apunten a archivos legibles. Si falta el token, puede haber eventos pero será más difícil entender las líneas del stack trace.

## Paso 3: preparar n8n para Telegram

1. Crea un espacio en n8n Cloud y un workflow nuevo.
2. Añade un nodo **Webhook** con método `POST`; guarda el workflow y copia su **Production URL**. Mantén esa dirección privada.
3. Añade un nodo **Telegram → Send Message** después del Webhook. Crea una credencial de Telegram en n8n con el token del bot y define el chat ID al que ya llegan las alertas.
4. En el texto del mensaje usa los campos del evento para mostrar título del issue, entorno, versión, enlace a Sentry y número de veces que ocurrió. No envíes el cuerpo completo de peticiones, cookies ni datos de socios.
5. Activa el workflow. La URL de prueba de n8n no sirve para alertas continuas; usa la **Production URL**.

## Paso 4: enviar alertas Sentry a n8n

En Sentry crea una regla de alertas del proyecto para **un issue nuevo** y selecciona una acción de webhook/notificación HTTP. Usa la Production URL de n8n. Si la pantalla de tu plan no ofrece la acción directamente, configura una integración de webhooks de Sentry con eventos de issues y usa la misma URL. Limita el flujo a eventos nuevos o escalados para que un mismo error repetido no inunde Telegram.

El nombre exacto de los menús y la disponibilidad de webhooks pueden variar por plan. Si no aparece una acción de webhook, no cambies secretos ni pegues tokens en otra pantalla: indícame qué opciones muestra Sentry y te guío con esa pantalla.

## Paso 5: verificar sin romper producción

1. Espera a que termine el deployment con las variables de Sentry.
2. Usa el botón de prueba de la integración de Sentry, si aparece, o provoca una excepción sólo en una preview/staging controlada; no generes un fallo deliberado en producción.
3. Confirma que el evento aparece en **Sentry → Issues** con entorno `production` o `preview` según corresponda.
4. Confirma que n8n ejecutó el workflow y que Telegram recibió título y enlace.
5. Si llega a Sentry pero no a Telegram, revisa la ejecución del workflow de n8n; si no llega a Sentry, revisa DSN, configuración de Vercel y el estado del deployment.

## Privacidad y ruido

No se capturan sesiones/replays ni datos personales por defecto. Antes de registrar un error de lógica de negocio, elimina del contexto nombres, teléfonos, correos, tokens, datos de pago y el contenido de formularios. Sentry debe recibir el tipo de operación, un código de error no sensible y una etiqueta de área (por ejemplo `checkout`, `booking` o `admin`), no los datos del cliente.
