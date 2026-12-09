/**
 * Carga y búsqueda de la base de conocimiento del asistente (00101).
 *
 * Todo lo que el bot dice viene de acá (o de los ajustes): nunca inventa
 * precios, horarios ni datos de contacto. La edición vive en el panel.
 */

export type ArmLocale = "es" | "en";

export interface ConocimientoItem {
  id: string;
  question: string;
  keywords: string;
  answer: string;
  sort: number;
}

export interface Ajustes {
  assistant_name: string;
  welcome_es: string;
  welcome_en: string;
  fallback_es: string;
  fallback_en: string;
  hours_es: string;
  hours_en: string;
}

/**
 * Datos públicos reales (00102): planes de membresía y productos con
 * precio, tomados de `plans` y `products`. Sólo campos públicos: nunca
 * costos, márgenes ni atributos internos. Pueden ser vacíos o nulos
 * cuando el catálogo no existe o el RPC no responde — el cerebro jamás
 * inventa una cifra.
 */
export interface PlanPublico {
  slug: string;
  name: string;
  price: number | null;
  currency: "NIO" | "USD";
  period: string | null;
  is_popular: boolean;
}

export interface ProductoPublico {
  name: string;
  price: number | null;
  currency: "NIO" | "USD";
  category: string;
}

export interface DatosPublicos {
  planes: PlanPublico[];
  productos: ProductoPublico[];
}

/** Cualquier cliente con `.rpc` (Supabase o el doble de tests). */
export type RpcClient = {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};

export async function cargarConocimiento(
  db: RpcClient,
  locale: ArmLocale,
): Promise<ConocimientoItem[]> {
  const { data, error } = await db.rpc("arm_conocimiento", {
    p_locale: locale,
  });
  if (error || !Array.isArray(data)) return [];
  return data as ConocimientoItem[];
}

export async function cargarAjustes(db: RpcClient): Promise<Ajustes | null> {
  const { data, error } = await db.rpc("arm_ajustes");
  if (error || !data || typeof data !== "object") return null;
  return data as Ajustes;
}

/**
 * Catálogo público de memberships + productos (00102). Devuelto por una
 * RPC `security definer` que filtra solo campos públicos; el cerebro usa
 * los precios reales y jamás inventa uno.
 */
export async function cargarDatosPublicos(
  db: RpcClient,
): Promise<DatosPublicos> {
  const { data, error } = await db.rpc("arm_datos_publicos");
  if (error || !data || typeof data !== "object") return { planes: [], productos: [] };
  const raw = data as { planes?: unknown; productos?: unknown };
  const planes = Array.isArray(raw.planes) ? (raw.planes as PlanPublico[]) : [];
  const productos = Array.isArray(raw.productos)
    ? (raw.productos as ProductoPublico[])
    : [];
  return {
    planes: planes.filter((p) => p && typeof p.name === "string"),
    productos: productos.filter((p) => p && typeof p.name === "string"),
  };
}

/**
 * Semilla DEMO de catálogo — sólo cuando NO hay Supabase (preview local).
 * Muestra el mismo formato que la RPC `arm_datos_publicos`; sin Supabase
 * presente manda siempre la base real editable desde el panel.
 */
export const DEMO_DATOS_PUBLICOS: DatosPublicos = {
  planes: [
    { slug: "mes", name: "Plan mensual", price: 1600, currency: "NIO", period: "month", is_popular: false },
    { slug: "trimestral", name: "Plan trimestral", price: 4200, currency: "NIO", period: "month", is_popular: true },
    { slug: "anual", name: "Plan anual", price: 14400, currency: "NIO", period: "month", is_popular: false },
  ],
  productos: [
    { name: "Proteína Whey", price: 2400, currency: "NIO", category: "suplementos" },
    { name: "Creatina monohidrato", price: 1800, currency: "NIO", category: "suplementos" },
  ],
};

/**
 * Semilla de DEMO — sólo se usa cuando NO hay Supabase configurado (el
 * widget del preview local/entorno de prueba). Textos idénticos a la
 * semilla de `00101_asistente_interno.sql`: nunca datos inventados. Con
 * Supabase presente manda siempre la base editable desde el panel.
 */
export const DEMO_AJUSTES: Ajustes = {
  assistant_name: "ARM",
  welcome_es:
    "¡Hola! Soy el asistente de Strong Fitness Gym. ¿En qué te puedo ayudar?",
  welcome_en: "Hi! I am the Strong Fitness Gym assistant. How can I help?",
  fallback_es:
    "No tengo esa respuesta ahora, pero el equipo de Strong Gym te la da por WhatsApp. ¿Dejas tu número para que te escriban?",
  fallback_en:
    "I don't have that answer right now, but the Strong Gym team will get it to you on WhatsApp. Want to leave your number so they message you?",
  hours_es:
    "Abrimos 6 días por semana; de lunes a viernes desde las 06:00. El horario exacto del día te lo confirma el equipo por WhatsApp.",
  hours_en:
    "We open 6 days a week; Monday to Friday from 6:00 AM. The team confirms the exact daily schedule on WhatsApp.",
};

export const DEMO_CONOCIMIENTO: Record<ArmLocale, ConocimientoItem[]> = {
  es: [
    {
      id: "demo-es-10",
      question: "¿Dónde están?",
      keywords: "donde ubicacion direccion mapa kilometro",
      answer:
        "Estamos en el km 28½ de la Carretera Vieja a León, en Los Cedros, Villa El Carmen.",
      sort: 10,
    },
    {
      id: "demo-es-20",
      question: "¿Qué clases tienen?",
      keywords: "clases boxeo zumba bailoterapia pesas gimnasio",
      answer:
        "Boxeo (9 clases por semana), bailoterapia, Zumba y pesas libres con máquinas modernas.",
      sort: 20,
    },
    {
      id: "demo-es-30",
      question: "¿Venden suplementos?",
      keywords: "suplementos proteina creatina tienda ropa",
      answer:
        "Sí: proteína whey, creatina, pre-entreno, aminoácidos, ganador de masa y ropa deportiva. Precios y disponibilidad por WhatsApp.",
      sort: 30,
    },
    {
      id: "demo-es-40",
      question: "¿La primera clase es gratis?",
      keywords: "gratis prueba clase prueba",
      answer:
        "Tu primera clase es gratis: completá el formulario de la portada y te confirmamos tu lugar por WhatsApp.",
      sort: 40,
    },
    {
      id: "demo-es-50",
      question: "¿A qué hora abren?",
      keywords: "horario abren hora abre",
      answer:
        "Abrimos 6 días por semana; de lunes a viernes desde las 06:00. El horario exacto del día te lo confirma el equipo por WhatsApp.",
      sort: 50,
    },
    {
      id: "demo-es-60",
      question: "¿Cómo me anotaro para una clase?",
      keywords: "anotaro registro inscribirse apuntarme como me apunto",
      answer:
        "Agenda tu clase por WhatsApp o completá el formulario de la portada. Te confirmamos el día, la hora y el lugar para tu primera clase gratuita.",
      sort: 60,
    },
    {
      id: "demo-es-70",
      question: "¿Qué debo llevar a la clase?",
      keywords: "que llevar traje ropa zapatos toalla agua",
      answer:
        "Ropa cómoda para moverte, zapatos deportivos, toalla y agua. Para boxeo lleva guantes; si no tienes, te prestamos los primeros días.",
      sort: 70,
    },
    {
      id: "demo-es-80",
      question: "¿Tienen entrenadores o profes?",
      keywords: "entrenadores profes trainers coaches instructor",
      answer:
        "Sí: un equipo de entrenadores certificados en boxeo, bailoterapia y pesas, que te guían en cada clase y tu rutina.",
      sort: 80,
    },
    {
      id: "demo-es-90",
      question: "¿Cómo puedo pagar?",
      keywords: "pagar pago metodo forma manera paga",
      answer:
        "Aceptamos transferencia, efectivo y tarjeta. Te coordinamos el pago por WhatsApp según el plan que elijas.",
      sort: 90,
    },
    {
      id: "demo-es-100",
      question: "¿Cómo contacto por WhatsApp?",
      keywords: "whatsapp contacto llamar telefono mensaje",
      answer:
        "Escríbele por WhatsApp al equipo de Strong Gym: te responden enseguida para aclarar horarios, precios y reservar tu clase.",
      sort: 100,
    },
    {
      id: "demo-es-110",
      question: "¿Cuál es el número de WhatsApp del gimnasio?",
      keywords: "numero whatsapp telefono gimnasio",
      answer:
        "El WhatsApp del gimnasio es +505 8449 1486 (wa.me/50584491486). Escríbenos ahí y te respondemos enseguida.",
      sort: 110,
    },
  ],
  en: [
    {
      id: "demo-en-10",
      question: "Where are you?",
      keywords: "where location address map",
      answer:
        "We are at km 28½ of the Old Road to León, in Los Cedros, Villa El Carmen.",
      sort: 10,
    },
    {
      id: "demo-en-20",
      question: "What classes do you have?",
      keywords: "classes boxing zumba dance weights gym",
      answer:
        "Boxing (9 classes per week), dance cardio, Zumba and free weights with modern machines.",
      sort: 20,
    },
    {
      id: "demo-en-30",
      question: "Do you sell supplements?",
      keywords: "supplements protein shop clothes",
      answer:
        "Yes: whey protein, creatine, pre-workout, amino acids, mass gainer and sportswear. Prices and availability on WhatsApp.",
      sort: 30,
    },
    {
      id: "demo-en-40",
      question: "Is the first class free?",
      keywords: "free trial class",
      answer:
        "Your first class is free: fill in the homepage form and we confirm your spot on WhatsApp.",
      sort: 40,
    },
    {
      id: "demo-en-50",
      question: "What are your opening hours?",
      keywords: "hours open schedule",
      answer:
        "We open 6 days a week; Monday to Friday from 6:00 AM. The team confirms the exact daily schedule on WhatsApp.",
      sort: 50,
    },
    {
      id: "demo-en-60",
      question: "How do I sign up for a class?",
      keywords: "sign up register enroll how join book",
      answer:
        "Book your class on WhatsApp or fill in the homepage form. We confirm the day, time and place for your free first class.",
      sort: 60,
    },
    {
      id: "demo-en-70",
      question: "What should I bring to class?",
      keywords: "bring what wear clothes shoes towel water",
      answer:
        "Comfortable clothes to move in, sports shoes, a towel and water. For boxing, bring gloves; if you do not have any, we lend them for the first days.",
      sort: 70,
    },
    {
      id: "demo-en-80",
      question: "Do you have trainers?",
      keywords: "trainers coaches instructors",
      answer:
        "Yes: a team of certified trainers in boxing, dance cardio and weights who guide you in every class and your routine.",
      sort: 80,
    },
    {
      id: "demo-en-90",
      question: "How can I pay?",
      keywords: "pay payment method",
      answer:
        "We accept transfer, cash and card. We arrange the payment on WhatsApp according to the plan you choose.",
      sort: 90,
    },
    {
      id: "demo-en-100",
      question: "How do I contact you on WhatsApp?",
      keywords: "whatsapp contact call message",
      answer:
        "Message the Strong Gym team on WhatsApp: they reply right away to clarify hours, prices and book your class.",
      sort: 100,
    },
    {
      id: "demo-en-110",
      question: "What is the gym's WhatsApp number?",
      keywords: "number whatsapp phone gym",
      answer:
        "The gym's WhatsApp is +505 8449 1486 (wa.me/50584491486). Message us there and we'll reply right away.",
      sort: 110,
    },
  ],
};

/** Minúsculas sin acentos ni signos: para comparar preguntas del usuario. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mejor respuesta del conocimiento para la pregunta del visitante.
 * Puntúa por palabras-clave presentes (más peso a las largas) y devuelve
 * `null` si no hay coincidencia: el llamador usa el texto de reserva.
 */
export function buscarRespuesta(
  items: ConocimientoItem[],
  texto: string,
): string | null {
  const consulta = ` ${normalizar(texto)} `;
  let mejor: { answer: string; score: number; sort: number } | null = null;

  for (const item of items) {
    const claves = normalizar(`${item.question} ${item.keywords}`)
      .split(" ")
      .filter((palabra) => palabra.length >= 4);
    let score = 0;
    for (const palabra of new Set(claves)) {
      if (consulta.includes(` ${palabra}`) || consulta.includes(`${palabra} `)) {
        score += palabra.length >= 6 ? 2 : 1;
      }
    }
    if (score > 0) {
      if (
        !mejor ||
        score > mejor.score ||
        (score === mejor.score && item.sort < mejor.sort)
      ) {
        mejor = { answer: item.answer, score, sort: item.sort };
      }
    }
  }

  return mejor?.answer ?? null;
}
