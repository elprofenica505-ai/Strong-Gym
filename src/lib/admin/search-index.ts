import { visibleModules, type PanelRole } from "./modules.ts";
import type { CashierPermissions } from "../finance/cashier-permissions.ts";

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
  buscar: "encontrar ficha nombre teléfono",
  nuevo: "alta crear registrar ficha",
  entrada: "asistencia checkin acceso visita pase del día",
  progreso: "medidas peso talla grasa rutina asistencia historial",
  importar: "csv carga masiva excel",
  ventas: "vender venta presencial mostrador cobro servicio plan",
  presencial: "recepción cliente existente nuevo cobrar servicio entrada asistencia",
  online: "tienda pedidos web comprobantes",
  prospectos: "leads interesados seguimiento embudo",
  mensajes: "consultas contacto bandeja inbox",
  arm: "asistente conversaciones mensajes equipo",
  caja: "finanzas arqueo cierre turno movimientos dinero",
  turno: "apertura cierre arqueo efectivo",
  movimientos: "ingresos egresos historial caja",
  contingencia: "offline sin internet apagón luz libreta emergencia hoja imprimir papel respaldo",
  finanzas: "dinero cobros gastos balances",
  cuentas: "deudas por cobrar abonos",
  gastos: "egresos pagos salidas",
  reportes: "resultados gráficas kpis mensual",
  clases: "reservas agenda horarios asistencia",
  reservas: "bookings sesiones agenda",
  asistencia: "lista asistencia sesión clases",
  inventario: "stock catálogo reposición productos",
  productos: "stock inventario venta particular registrado",
  catalogo: "productos stock existencias",
  compras: "reposicion proveedor existencias",
  equipo: "personal usuarios roles entrenadores asignaciones",
  roles: "usuarios permisos empleados cajero caja interruptores",
  entrenadores: "solicitudes accesos pedidos coaches",
  asignaciones: "coaches profesores instructores clientes",
  configuracion: "configuración ajustes gimnasio",
  disciplinas: "artes marciales clases",
  planes: "modalidades paquetes membresias",
  horarios: "grilla calendario días",
  categorias: "tipos etiquetas",
  tarifas: "precios pesos dólares",
  dinero: "bancos transferencias cuentas",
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
export function buildSearchIndex(
  role: PanelRole,
  demo = false,
  cashierPermissions?: CashierPermissions | null,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const mod of visibleModules(role, demo, cashierPermissions)) {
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
