/** Texto de consentimiento provisional, pendiente de revisión legal del gimnasio. */
export const FACE_ATTENDANCE_CONSENT_VERSION = "face-attendance-draft-v1";

export const FACE_ATTENDANCE_CONSENT_ES =
  "Autorizo voluntariamente el uso de una plantilla matemática de mi rostro únicamente para identificarme y registrar mi asistencia. La cámara procesa la imagen en este dispositivo; la imagen no se envía ni se guarda. Puedo retirar este consentimiento y solicitar la eliminación de la plantilla desde esta misma sección. Si no acepto, puedo registrar mi entrada con el personal. Este texto es un borrador y debe ser aprobado por el gimnasio antes de habilitar la función.";

export const FACE_ATTENDANCE_CONSENT_EN =
  "I voluntarily authorize the use of a mathematical face template only to identify me and record attendance. The camera processes the image on this device; the image is not uploaded or stored. I may withdraw this consent and request deletion of the template from this section. If I do not consent, staff can record my entry. This text is a draft and must be approved by the gym before enabling the feature.";

export function isValidFaceDescriptor(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 128 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item) && item >= -2 && item <= 2)
  );
}
