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
