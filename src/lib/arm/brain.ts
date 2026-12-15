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
  type DatosPublicos,
} from "./knowledge";
import { siteConfig } from "@/config/site";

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
  // Frases comunes que no son nombres (evita capturas tontas): preguntas
  // de contacto (WhatsApp/teléfono) nunca se tratan como nombre propio.
  const q = normalizar(t);
  const noEsNombre =
    /(que|hola|precio|horario|clase|gracias|donde|cuanto|info|quiero|whatsapp|telefono|telefon|numero|contacto|llamar|wa\.me|phone|contact|gimn)/.test(
      q,
    );
  return !noEsNombre;
}

function digitsDe(texto: string): string {
  return texto.replace(/\D/g, "");
}

/**
 * Una vuelta del cerebro: decide la respuesta (y si toca avanzar en la
 * captura) sin tocar la base de datos.
 */
/** Formato de un precio público sin inventarlo: `C$ 1,600` o `US$ 30`. */
function formatoPrecio(
  price: number | null | undefined,
  currency: "NIO" | "USD" | null | undefined,
): string | null {
  if (price === null || price === undefined || !Number.isFinite(price)) return null;
  const symbol = currency === "USD" ? "US$" : "C$";
  return `${symbol} ${Math.round(price).toLocaleString("es-NI")}`;
}

/** «/mes» según el periodo del plan (coincide con el `dict` de la portada). */
function periodoLabel(period: string): string {
  if (period === "session") return "/ sesión";
  if (period === "week") return "/ semana";
  if (period === "fortnight") return "/ quincena";
  return "/ mes";
}

function periodLabelEn(period: string): string {
  if (period === "session") return "/ session";
  if (period === "week") return "/ week";
  if (period === "fortnight") return "/ fortnight";
  return "/ month";
}

/**
 * Una vuelta del cerebro: decide la respuesta (y si toca avanzar en la
 * captura) sin tocar la base de datos. `datos` puede ser vacío: en ese
 * caso los precios caen en la reserva honesta, jamás en una cifra inventada.
 */
export function responderArm(entrada: {
  items: ConocimientoItem[];
  ajustes: Ajustes | null;
  estado: ArmEstado;
  text: string;
  locale: ArmLocale;
  datos?: DatosPublicos;
}): ArmResultado {
  const { items, ajustes, estado, text, locale } = entrada;
  const datos: DatosPublicos = entrada.datos ?? { planes: [], productos: [] };
  const es = locale === "es";
  // Reserva HONESTA y PROACTIVA: nunca dice «lo intento más al rato». Si
  // no sabe, deriva de inmediato al equipo por WhatsApp (y ofrece dejar el
  // número para que le escriban). Si hay texto configurado, se respeta.
  const reservaProactiva = es
    ? "No tengo esa respuesta ahora, pero el equipo de Strong Gym te la da por WhatsApp. ¿Dejas tu número para que te escriban?"
    : "I don't have that answer right now, but the Strong Gym team will get it to you on WhatsApp. Want to leave your number so they message you?";
  const reserva = ajustes
    ? es
      ? ajustes.fallback_es
      : ajustes.fallback_en
    : reservaProactiva;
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

  // 2b) WhatsApp / teléfono / contacto: responde con el NÚMERO REAL del
  //     gimnasio (de siteConfig), jamás inventado ni derivado a precios.
  //     Prioridad ABOVE de precios para que «número del WhatsApp» no se
  //     confunda con «cuánto cuesta».
  if (/(whatsapp|telefono|telefon|numero|numero de|contacto|llamar|wa\.me|phone|contact)/.test(q)) {
    const wa = siteConfig.whatsapp;
    const tel = siteConfig.phoneIntl;
    return {
      reply: es
        ? `El WhatsApp del gimnasio es ${tel} (wa.me/${wa}). Escríbenos ahí y te respondemos enseguida.`
        : `The gym's WhatsApp is ${tel} (wa.me/${wa}). Message us there and we'll reply right away.`,
    };
  }

  // 3) Horarios: texto configurado (jamás inventado).
  if (/(horario|abren|abre|hora|open|hours|schedule)/.test(q)) {
    const respuesta = buscarRespuesta(items, text);
    if (respuesta) return { reply: respuesta };
    return {
      reply: ajustes ? (es ? ajustes.hours_es : ajustes.hours_en) : reserva,
    };
  }

  // 4) Precios y membresías: prioridad al catálogo REAL (00102); si no
  //    hay catálogo, al conocimiento configurado; jamás inventa una cifra.
  if (/(membresia|membresias|cuota|plan de|precio|cuanto|cuesta|costo|price|how much|cost)/.test(q)) {
    const conoc = buscarRespuesta(items, text);

    if (datos.planes.length > 0) {
      const lista = datos.planes
        .slice(0, 6)
        .map((p) => {
          const precio = formatoPrecio(p.price, p.currency);
          const periodo = p.period
            ? es
              ? periodoLabel(p.period)
              : periodLabelEn(p.period)
            : "";
          return `${p.name}${precio ? ` — ${precio}${periodo}` : ""}`;
        })
        .join(" · ");
      const pop = datos.planes.some((p) => p.is_popular)
        ? es
          ? " El plan más elegido está marcado con ★."
          : " The most chosen plan is marked with ★."
        : "";
      return {
        reply: es
          ? `Las membresías que tenemos ahora: ${lista}.${pop} Te ayudo a elegir la que mejor te queda.`
          : `Our current memberships: ${lista}.${pop} I can help you pick the one that suits you.`,
      };
    }

    // El conocimiento de suplementos habla de «precios por WhatsApp»; si no
    // hay match específico, reservamos en lugar de armar una cifra.
    return { reply: conoc ?? reserva };
  }

  // 4b) Tienda: catálogo real de productos con precio (00102); sin
  //     catálogo, conocimiento; jamás inventa una cifra.
  if (datos.productos.length > 0 && /(producto|productos|tienda|suplemento|proteina|cretina|venden|shop)/.test(q)) {
    const lista = datos.productos
      .slice(0, 6)
      .map((p) => {
        const precio = formatoPrecio(p.price, p.currency);
        return `${p.name}${precio ? ` — ${precio}` : ""}`;
      })
      .join(" · ");
    return {
      reply: es
        ? `En tienda tenemos: ${lista}. Si quieres algo que no veas, te lo chequeo.`
        : `In store we have: ${lista}. Ask me about anything else you need.`,
    };
  }

  // 5) Conocimiento configurado (clases, ubicación, tienda, prueba…).
  const respuesta = buscarRespuesta(items, text);
  if (respuesta) return { reply: respuesta };

  // 6) Reserva honesta: el equipo confirma.
  return { reply: reserva };
}
