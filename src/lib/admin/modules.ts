/**
 * Mapa único de módulos del panel: navegación, accesos rápidos y búsqueda.
 * Define destinos visibles, no sustituye las comprobaciones de acceso de cada página.
 */

export type PanelRole = "admin" | "superadmin" | "cashier" | "trainer" | "member" | "staff" | null | undefined;
export type PanelAccessLevel = "all" | "finance" | "trainer" | "none";

export interface PanelChild {
  id: string;
  label: string;
  href: string;
  /** Sólo administración. */
  adminOnly?: boolean;
}

export interface PanelModule {
  id: "inicio" | "clientes" | "ventas" | "caja" | "finanzas" | "clases" | "inventario" | "equipo" | "configuracion" | "ayuda" | "entrenador";
  label: string;
  description: string;
  href: string;
  adminOnly?: boolean;
  trainerOnly?: boolean;
  children: PanelChild[];
}

export const PANEL_MODULES: PanelModule[] = [
  {
    id: "entrenador",
    label: "Mis clientes",
    description: "Tus clientes asignados y su asistencia. Pedí acceso a otros clientes.",
    href: "/panel/entrenador",
    trainerOnly: true,
    children: [],
  },
  { id: "inicio", label: "Inicio", description: "Resumen del día, pendientes y accesos rápidos.", href: "/panel", children: [] },
  {
    id: "clientes",
    label: "Clientes y recepción",
    description: "Buscá o creá fichas, registrá entradas al gimnasio con QR y revisá asistencia e historial.",
    href: "/panel/clientes",
    children: [
      { id: "progreso", label: "Asistencia e historial", href: "/panel/clientes" },
      { id: "medidas", label: "Progreso y medidas", href: "/panel/progreso" },
      { id: "importar", label: "Importar clientes", href: "/panel/importar", adminOnly: true },
    ],
  },
  {
    id: "ventas",
    label: "Ventas",
    description: "Registrá ventas presenciales, atendé pedidos online y da seguimiento a prospectos.",
    href: "/panel/ventas/resumen",
    children: [
      { id: "presencial", label: "Nueva venta presencial", href: "/panel/caja" },
      { id: "producto-particular", label: "Venta de producto sin ficha", href: "/panel/productos" },
      { id: "online", label: "Pedidos online", href: "/panel/ventas" },
      { id: "prospectos", label: "Prospectos", href: "/panel/operacion?tab=leads" },
      { id: "mensajes", label: "Mensajes de contacto", href: "/panel/operacion?tab=messages" },
    ],
  },
  {
    id: "caja",
    label: "Caja",
    description: "Apertura y cierre, cobros, entradas y movimientos del turno.",
    href: "/panel/caja",
    children: [],
  },
  {
    id: "finanzas",
    label: "Finanzas",
    description: "Cuentas por cobrar, gastos, cuentas, transferencias e informes.",
    href: "/panel/finanzas",
    children: [
      { id: "cuentas", label: "Cuentas por cobrar", href: "/panel/cuentas" },
      { id: "gastos", label: "Gastos", href: "/panel/gastos" },
      { id: "dinero", label: "Cuentas y transferencias", href: "/panel/administracion/dinero", adminOnly: true },
      { id: "reportes", label: "Informes", href: "/panel/reportes" },
    ],
  },
  {
    id: "clases",
    label: "Clases",
    description: "Reservas y asistencia a clases; distinto de las entradas de clientes al gimnasio.",
    href: "/panel/operacion",
    children: [
      { id: "reservas", label: "Reservas y asistencia", href: "/panel/operacion?tab=bookings" },
      { id: "horarios", label: "Horarios y configuración de clases", href: "/panel/administracion/horarios", adminOnly: true },
    ],
  },
  {
    id: "inventario",
    label: "Inventario",
    description: "Productos, compras y existencias del gimnasio.",
    href: "/panel/productos",
    children: [{ id: "productos", label: "Productos y existencias", href: "/panel/productos" }],
  },
  {
    id: "equipo",
    label: "Equipo",
    description: "Personal, roles, entrenadores, asignaciones y accesos.",
    href: "/panel/administracion",
    adminOnly: true,
    children: [
      { id: "roles", label: "Personal y roles", href: "/panel/administracion/roles", adminOnly: true },
      { id: "entrenadores", label: "Entrenadores y accesos", href: "/panel/administracion/entrenadores", adminOnly: true },
      { id: "asignaciones", label: "Equipo y asignaciones", href: "/panel/administracion/equipo", adminOnly: true },
    ],
  },
  {
    id: "configuracion",
    label: "Configuración",
    description: "Planes, disciplinas, tarifas y categorías del gimnasio.",
    href: "/panel/configuracion",
    adminOnly: true,
    children: [
      { id: "disciplinas", label: "Disciplinas", href: "/panel/administracion/disciplinas", adminOnly: true },
      { id: "planes", label: "Planes y modalidades", href: "/panel/administracion/planes", adminOnly: true },
      { id: "tarifas", label: "Tarifas", href: "/panel/administracion/tarifas", adminOnly: true },
      { id: "categorias", label: "Categorías", href: "/panel/administracion/categorias", adminOnly: true },
    ],
  },
  {
    id: "ayuda",
    label: "Ayuda y herramientas",
    description: "Guía de uso y herramientas especiales para preparar y administrar el sistema.",
    href: "/panel/ayuda",
    adminOnly: true,
    children: [
      { id: "herramientas", label: "Herramientas especiales", href: "/panel/herramientas", adminOnly: true },
      { id: "guia", label: "Guía de uso", href: "/panel/ayuda", adminOnly: true },
    ],
  },
];

export function panelAccess(role: PanelRole, demo = false): PanelAccessLevel {
  if (demo) return "all";
  if (role === "admin" || role === "superadmin") return "all";
  if (role === "cashier") return "finance";
  if (role === "trainer") return "trainer";
  return "none";
}

export function visibleModules(role: PanelRole, demo = false): PanelModule[] {
  const access = panelAccess(role, demo);
  if (access === "none") return [];
  if (access === "trainer") return PANEL_MODULES.filter((m) => m.trainerOnly).map((m) => ({ ...m, children: [] }));
  const isAdmin = access === "all";
  return PANEL_MODULES.filter((m) => !m.trainerOnly && (isAdmin || !m.adminOnly)).map((m) => ({
    ...m,
    children: m.children.filter((c) => isAdmin || !c.adminOnly),
  }));
}

/** Cuatro destinos frecuentes, accesibles directamente desde la barra móvil. */
export const BOTTOM_NAV_IDS = ["inicio", "clientes", "ventas", "caja"] as const;
export function bottomNavTabs(modules: PanelModule[]): PanelModule[] {
  return modules.filter((m) => (BOTTOM_NAV_IDS as readonly string[]).includes(m.id));
}
export function bottomNavRest(modules: PanelModule[]): PanelModule[] {
  return modules.filter((m) => !(BOTTOM_NAV_IDS as readonly string[]).includes(m.id));
}

/** Módulo activo según la ruta (la ruta más específica gana). */
export function activeModuleId(pathname: string, modules: PanelModule[]): string | null {
  const [path, query = ""] = pathname.split("?", 2);
  let best: { id: string; length: number; isModuleRoot: boolean } | null = null;
  for (const m of modules) {
    const candidates = [m.href, ...m.children.map((c) => c.href)];
    for (let index = 0; index < candidates.length; index += 1) {
      const [href, hrefQuery] = candidates[index].split("?", 2);
      const pathMatches = href === "/panel" ? path === href : path === href || path.startsWith(href + "/");
      const queryMatches = !hrefQuery || hrefQuery === query;
      const isModuleRoot = index === 0;
      const specificity = href.length + (hrefQuery && queryMatches ? hrefQuery.length : 0);
      if (pathMatches && queryMatches && (!best || specificity > best.length || (specificity === best.length && isModuleRoot && !best.isModuleRoot))) {
        best = { id: m.id, length: specificity, isModuleRoot };
      }
    }
  }
  return best?.id ?? null;
}
