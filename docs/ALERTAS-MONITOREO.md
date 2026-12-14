# Alertas de Vercel y Supabase por Telegram

El repositorio cuenta con tres tipos de aviso:

1. **Fallo del CI:** se conserva el aviso de compilación y pruebas fallidas.
2. **Vercel:** avisa si un deployment de **Producción** termina en error o fallo y añade el enlace cuando GitHub lo proporciona, sin importar si se inició desde Git o desde el panel. Los errores de Preview siguen visibles como checks del PR y no mandan Telegram.
3. **Supabase:** cada 10 minutos revisa los servicios de Auth, REST/base de datos y Realtime. Envía un aviso al detectar una caída y otro cuando se recuperan; no repite el mismo aviso durante cada revisión de una caída continua.

## Secretos de GitHub Actions

En GitHub, abre **Settings → Secrets and variables → Actions → Repository secrets**. El monitor de Supabase requiere:

- `SUPABASE_URL`: URL del proyecto Supabase.
- `SUPABASE_SERVICE_ROLE`: clave service role del mismo proyecto. El monitor la utiliza únicamente para las solicitudes de salud. Esta clave tiene privilegios elevados y puede omitir RLS: guárdala sólo como Repository Secret, no la registres ni la imprimas, y no la uses en el navegador.

Los tres flujos de notificación usan también los secretos ya configurados para Telegram:

- `ALERT_WEBHOOK_URL`
- `ALERT_CHANNEL` con valor `telegram`
- `TELEGRAM_CHAT_ID`

Son **Repository secrets de GitHub Actions**, independientes de las Environment Variables de Vercel. No pegues los valores en código, issues ni conversaciones. Si una variable existe solamente en Variables y el workflow la lee desde `secrets`, no la recibirá. Un fallo del webhook o la ausencia de la URL ahora hace fallar visiblemente el job de alerta; no se marca como enviado ni se oculta con código de salida 0.

## Probar el monitor

Después de integrar el workflow en `main`, ve a **Actions → Monitor de Supabase → Run workflow**. Ejecutarlo comprueba el estado actual. Si todo está bien, no envía un mensaje de prueba; sólo avisa ante un cambio de estado.

El aviso manual del bot sigue estando en **Actions → CI → Run workflow → probar_alerta**.

## Alcance y límites

Estas comprobaciones detectan indisponibilidad de los servicios indicados y despliegues fallidos de Producción. No inspeccionan el contenido de datos, no ejecutan cobros ni prueban cada ruta del sitio. Tampoco sustituyen la observabilidad de excepciones de runtime, consultas lentas o errores puntuales de una función; para eso hace falta integrar una plataforma de observabilidad o un log drain.
