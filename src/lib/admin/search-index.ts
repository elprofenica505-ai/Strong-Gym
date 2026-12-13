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
  clientes: "fichas recepción qr socios entradas asistencia historial importar",
  progreso: "medidas peso talla grasa rutina progreso",
  medidas: "peso talla medidas historial evolución",
  importar: "csv carga masiva excel cargar clientes",
  ventas: "nueva venta presencial vender online pedidos prospectos",
  presencial: "cobrar venta mostrador producto cliente servicio",
  "producto-particular": "venta producto sin cliente ficha público mostrador",
  online: "pedidos tienda ordenes por verificar",
  prospectos: "seguimiento interesados clientes potenciales embudo",
  mensajes: "consultas contacto inbox",
  caja: "cobrar cobro arqueo apertura cierre turno movimientos",
  finanzas: "dinero cobros informe",
  cuentas: "deudas por cobrar abonos",
  gastos: "egresos pagos salidas",
  dinero: "bancos transferencias cuentas métodos de pago",
  reportes: "resultados gráficas kpis mensual informes",
  clases: "reservas asistencia clases horarios calendario",
  reservas: "asistencia clase reservas sesiones",
  horarios: "grilla calendario días",
  inventario: "productos compras stock existencias",
  productos: "stock inventario venta compras",
  equipo: "personal roles entrenadores asignaciones accesos",
  roles: "usuarios permisos empleados",
  entrenadores: "coaches profesores instructores accesos",
  asignaciones: "clientes asignados entrenadores",
  configuracion: "configuración ajustes planes disciplinas tarifas categorías",
  disciplinas: "artes marciales clases",
  planes: "modalidades paquetes membresías",
  tarifas: "precios pesos dólares",
  categorias: "tipos etiquetas categorías",
  ayuda: "guía tutorial manual cómo herramientas especiales",
  herramientas: "utilidades limpieza entrega importación",
  guia: "ayuda tutorial manual",
  entrenador: "mis clientes asignados",
};

/** Normaliza para comparar sin acentos ni mayúsculas. */
export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Índice plano de destinos del panel para la paleta de búsqueda. Respeta permisos por rol. */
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
export function searchEntries(entries: SearchEntry[], query: string, limit = 8): SearchEntry[] {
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
