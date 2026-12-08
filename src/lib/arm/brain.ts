/**
 * Cerebro del asistente ARM — v1 local y configurable.
 *
 * Reglas de oro (spec):
 *   · Nunca inventa precios, horarios ni datos: responde con el conocimiento
 *     configurado o con el texto de reserva («el equipo lo confirmará»).
 *   · La captura es progresiva: se puede charlar sin datos; el lead sólo
 *     nace con nombre + teléfono válidos (lo decide el RPC, no acá).
 *   · Sin IA externa: determinístico, sin llamadas de red.
 *
 * `responderArm` es puro (recibe estado + conocimiento + ajustes), así que
 * se prueba directo en tests.
 */
import {
  buscarRespuesta,
  normalizar,
  type Ajustes,
  type ArmLocale,
  type ConocimientoItem,
} from "./knowledge";

export interface ArmEstado {
  full_name: string | null;
  phone: string | null;
}

export interface ArmCapture {
  full_name?: string;
  phone?: string;
}

export interface ArmResultado {
  reply: string;
  /** Sólo presente cuando la visita avanzó en la captura de contacto. */
  capture?: ArmCapture;
}

const SALUDO_ES =
  /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|hi|hello|good (morning|afternoon|evening))\b/;
const TELEFONO_RE = /\+?\d[\d\s().-]{5,}\d/;
/** Nombre simple: letras/espacios, sin números ni signos raros. */
const NOMBRE_RE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]{2,60}$/;

function esNombre(texto: string): boolean {
  const t = texto.trim();
  if (TELEFONO_RE.test(t)) return false;
  if (t.length < 2 || t.length > 60) return false;
  if (!NOMBRE_RE.test(t)) return false;
  // Frases comunes que no son nombres (evita capturas tontas).
  const q = normalizar(t);
  const noEsNombre =
    /(que|hola|precio|horario|clase|gracias|donde|cuanto|info|quiero)/.test(q);
  return !noEsNombre;
}

function digitsDe(texto: string): string {
  return texto.replace(/\D/g, "");
}

/**
 * Una vuelta del cerebro: decide la respuesta (y si toca avanzar en la
 * captura) sin tocar la base de datos.
 */
export function responderArm(entrada: {
  items: ConocimientoItem[];
  ajustes: Ajustes | null;
  estado: ArmEstado;
  text: string;
  locale: ArmLocale;
}): ArmResultado {
  const { items, ajustes, estado, text, locale } = entrada;
  const es = locale === "es";
  const reserva = ajustes
    ? es
      ? ajustes.fallback_es
      : ajustes.fallback_en
    : es
      ? "El equipo te confirma ese dato por WhatsApp."
      : "The team will confirm that on WhatsApp.";
  const saludo = ajustes
    ? es
      ? ajustes.welcome_es
      : ajustes.welcome_en
    : es
      ? "¡Hola! ¿En qué te puedo ayudar?"
      : "Hi! How can I help?";

  // 1) Captura progresiva: teléfono o nombre detectados en el mensaje.
  const captura: ArmCapture = {};
  const posibleTelefono = text.match(TELEFONO_RE);
  if (posibleTelefono && digitsDe(posibleTelefono[0]).length >= 6) {
    captura.phone = digitsDe(posibleTelefono[0]);
  }
  if (!estado.full_name && esNombre(text)) {
    captura.full_name = text.trim();
  }

  if (captura.phone || captura.full_name) {
    const nombreListo = Boolean(estado.full_name || captura.full_name);
    const telefonoListo = Boolean(estado.phone || captura.phone);

    if (nombreListo && telefonoListo) {
      return {
        reply: es
          ? "¡Listo! Anotamos tu interés — el equipo te escribe por WhatsApp para coordinar tu clase de prueba."
          : "Done! We noted your interest — the team will message you on WhatsApp to coordinate your free trial class.",
        capture: captura,
      };
    }
    if (captura.phone && !nombreListo) {
      return {
        reply: es
          ? "Anoté tu número. ¿Me decís tu nombre para completar?"
          : "I got your number. May I have your name to complete it?",
        capture: captura,
      };
    }
    // Sólo llegó el nombre.
    return {
      reply: es
        ? `¡Gracias${captura.full_name ? `, ${captura.full_name}` : ""}! Para agendar, dejame también tu número de WhatsApp.`
          : "Thanks! To book, leave me your WhatsApp number too.",
      capture: captura,
    };
  }

  const q = normalizar(text);

  // 2) Saludo.
  if (q.length <= 30 && SALUDO_ES.test(q)) {
    return { reply: saludo };
  }

  // 3) Horarios: texto configurado (jamás inventado).
  if (/(horario|abren|abre|hora|open|hours|schedule)/.test(q)) {
    const respuesta = buscarRespuesta(items, text);
    if (respuesta) return { reply: respuesta };
    return {
      reply: ajustes ? (es ? ajustes.hours_es : ajustes.hours_en) : reserva,
    };
  }

  // 4) Precios: sólo conocimiento configurado; jamás inventa.
  if (/(precio|cuanto|cuesta|costo|price|how much|cost)/.test(q)) {
    const respuesta = buscarRespuesta(items, text);
    // El conocimiento de suplementos habla de «precios por WhatsApp»; si no
    // hay match específico, reservamos en lugar de armar una cifra.
    return { reply: respuesta ?? reserva };
  }

  // 5) Conocimiento configurado (clases, ubicación, tienda, prueba…).
  const respuesta = buscarRespuesta(items, text);
  if (respuesta) return { reply: respuesta };

  // 6) Reserva honesta: el equipo confirma.
  return { reply: reserva };
}
