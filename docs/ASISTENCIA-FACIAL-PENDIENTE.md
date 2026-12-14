# Asistencia facial — revisión pendiente, no habilitar

Este PR prepara un piloto opt-in, pero no lo activa. Está desactivado en la app porque `FACE_ATTENDANCE_ENABLED` no está configurado y, en SQL, porque la migración 00115 crea `face_attendance_feature_flags.enabled = false`. La migración **no se ha aplicado a Supabase remoto** y no se configura Vercel desde este cambio.

## Flujo preparado

- La persona cliente adulta acepta un consentimiento facial independiente desde Mi cuenta y luego decide enrolar su rostro. Rechazarlo no afecta la asistencia manual.
- La cámara, detección y generación del descriptor 128D usan `@vladmandic/face-api` (API compatible con face-api.js) en el navegador y pesos locales en `public/models`. Las imágenes no se envían ni se almacenan; sí se envía el descriptor matemático a la API para enrolamiento o comparación.
- El endpoint de Next.js sólo valida sesión, rol, origen y forma del descriptor; no hace inferencia. La comparación, comprobación de vigencia y registro único diario ocurren en una RPC de Supabase.
- La RPC busca una plantilla con distancia máxima 0.48 y exige margen de 0.06 frente a la segunda coincidencia. Si es ambigua, no registra asistencia. Estos valores son iniciales, no están calibrados y requieren pruebas controladas.
- Si existe vigencia de gimnasio válida hoy (incluye un pase del día que haya generado vigencia), registra `client_visits.source = 'face'`. Si no, no registra entrada y recepción puede abrir la ficha para cobrar/revisar; también puede indicar que deniega el paso. Un rostro desconocido permite ir al formulario existente de alta.
- El rechazo muestra alerta visual y un tono corto de 880 Hz a volumen bajo. Si el navegador bloquea audio, la alerta visual permanece.
- El enrolamiento facial está limitado por ahora a clientes adultos con ficha y cuenta vinculada. Menores y personas sin fecha de nacimiento conservan el proceso manual.

## Barreras para mantenerlo apagado

1. UI y operaciones de escritura requieren `FACE_ATTENDANCE_ENABLED=true` en el servidor.
2. Las RPC de aceptación, enrolamiento y check-in exigen además `face_attendance_feature_flags.enabled=true` en Supabase.
3. La migración revoca lectura directa de la tabla de plantillas y permite acceso únicamente por RPC con comprobaciones de identidad/rol.
4. No se suben imágenes ni se aplican migraciones al proyecto conectado en este PR.

Para activar, el dueño debe aprobar el propósito, texto/versión y retención con asesoría legal local; validar la alternativa manual; revisar los falsos positivos/negativos con participantes que hayan consentido; evaluar suplantación mediante foto/pantalla y decidir si hace falta detección de vida; ensayar la migración en staging; y sólo entonces activar la bandera SQL y el env de forma coordinada.

La prueba actual **no incluye liveness/anti-spoofing**. No usar como único control de una puerta física. No está validado el tratamiento o plazo legal definitivo, ni se ha medido el umbral con datos representativos.

## Desactivación y retiro

Si el piloto llegara a activarse y luego se pausa, primero poner en `false` la bandera SQL. Mantener el env de la app y la pantalla de Mi cuenta disponibles mientras existan plantillas, para que cada persona pueda retirar el consentimiento y borrar su descriptor. Después de confirmar que no quedan plantillas, quitar `FACE_ATTENDANCE_ENABLED`. La tabla conserva sólo el registro de aceptación/revocación, no el descriptor borrado.

## Pruebas locales

- `npm run test:face-attendance`
- `npm run typecheck`
- `npm run lint`
- `npm run build:install:check`

No se ha probado la cámara con clientes ni con datos faciales reales. En CI se valida la estructura, las barreras por defecto, la lógica SQL y los casos unitarios.
