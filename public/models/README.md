# Modelos faciales locales — prototipo desactivado

Estos archivos de pesos se sirven desde el mismo sitio para ejecutar detección, landmarks y extracción de descriptor en el navegador. Proceden del proyecto `justadudewhohacks/face-api.js` (licencia MIT, copia en `LICENSE.face-api.js`). No se envían imágenes a la API ni se guardan en el repositorio fuera de estos modelos públicos.

El reconocimiento está desactivado salvo que el servidor tenga `FACE_ATTENDANCE_ENABLED=true`. No habilitar esa variable ni aplicar la migración `00115` a producción hasta aprobar el texto legal, evaluar el umbral/errores y validar la protección contra suplantación. La coincidencia facial por sí sola no prueba presencia física.
