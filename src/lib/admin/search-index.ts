import { visibleModules, type PanelRole } from "./modules.ts";

/** Entrada del buscador del panel: una sección o subsección navegable. */
export interface SearchEntry {
  id: string;
  label: string;
  href: string;
  /** Módulo al que pertenece; da contexto en los resultados. */
  group: string;
  keywords: string;
}

/** Sinónimos por id: amplían lo que el usuario puede escribir. */
const SYNONYMS: Record<string, string> = {
  inicio: "panel resumen hoy pendientes",
  clientes: "fichas recepción qr socios",
  progreso: "medidas peso talla grasa rutina",
  finanzas: "dinero cobros",
  caja: "cobrar cobro arqueo cierre turno",
  cuentas: "deudas por cobrar abonos",
  gastos: "egresos pagos salidas",
  productos: "stock inventario venta",
  reportes: "resultados gráficas kpis mensual",
  operacion: "reservas mensajes",
  administracion: "configuración ajustes",
  roles: "usuarios permisos empleados",
  entrenadores: "solicitudes accesos pedidos",
  equipo: "coaches profesores instructores",
  disciplinas: "artes marciales clases",
  planes: "modalidades paquetes",
  horarios: "grilla calendario días",
  categorias: "tipos etiquetas",
  tarifas: "precios pesos dólares",
  dinero: "bancos transferencias cuentas",
  importar: "csv carga masiva excel",
  herramientas: "utilidades limpieza entrega",
  ayuda: "guía tutorial manual cómo",
  entrenador: "mis clientes asignados",
};

/** Normaliza para comparar sin acentos ni mayúsculas. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Índice plano de destinos del panel para la paleta de búsqueda. Se construye
 * desde `visibleModules`, así que respeta los permisos por rol.
 */
export function buildSearchIndex(role: PanelRole, demo = false): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const mod of visibleModules(role, demo)) {
    entries.push({
      id: mod.id,
      label: mod.label,
      href: mod.href,
      group: "",
      keywords: `${mod.description} ${SYNONYMS[mod.id] ?? ""}`,
    });
    for (const child of mod.children) {
      entries.push({
        id: `${mod.id}.${child.id}`,
        label: child.label,
        href: child.href,
        group: mod.label,
        keywords: SYNONYMS[child.id] ?? "",
      });
    }
  }
  return entries;
}

/** Filtra el índice por la consulta: insensible a acentos y mayúsculas. */
export function searchEntries(
  entries: SearchEntry[],
  query: string,
  limit = 8,
): SearchEntry[] {
  const q = normalizeSearch(query);
  if (!q) return entries.slice(0, limit);
  const scored: { entry: SearchEntry; score: number }[] = [];
  for (const entry of entries) {
    const label = normalizeSearch(entry.label);
    const haystack = normalizeSearch(`${entry.label} ${entry.group} ${entry.keywords}`);
    if (!haystack.includes(q)) continue;
    const score = label.startsWith(q) ? 0 : label.includes(q) ? 1 : 2;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, limit).map((s) => s.entry);
}
