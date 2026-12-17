import type { CashierPermissions } from "../finance/cashier-permissions.ts";

/**
 * Mapa único del panel: define qué tarea vive en cada módulo y qué roles
 * pueden descubrirla. Las rutas y las páginas siguen aplicando sus propios
 * controles; este catálogo no reemplaza la autorización.
 */

export type PanelRole = "admin" | "superadmin" | "cashier" | "trainer" | "member" | "staff" | null | undefined;
export type PanelAccessLevel = "all" | "finance" | "trainer" | "none";
export type PanelNavGroup = "dia" | "gestion" | "equipo" | "ayuda";

export interface PanelChild {
  id: string;
  label: string;
  href: string;
  adminOnly?: boolean;
}

export interface PanelModule {
  id: "inicio" | "clientes" | "ventas" | "caja" | "finanzas" | "clases" | "inventario" | "equipo" | "configuracion" | "ayuda" | "entrenador";
  label: string;
  shortLabel: string;
  description: string;
  href: string;
  navGroup: PanelNavGroup;
  adminOnly?: boolean;
  trainerOnly?: boolean;
  children: PanelChild[];
}

export const PANEL_NAV_GROUPS: { id: PanelNavGroup; label: string }[] = [
  { id: "dia", label: "Atención y trabajo diario" },
  { id: "gestion", label: "Control y gestión" },
  { id: "equipo", label: "Equipo y configuración" },
  { id: "ayuda", label: "Ayuda" },
];

export const PANEL_MODULES: PanelModule[] = [
  {
    id: "inicio",
    label: "Inicio",
    shortLabel: "Inicio",
    description: "Resumen de hoy y accesos directos a las tareas frecuentes.",
    href: "/panel",
    navGroup: "dia",
    children: [],
  },
  {
    id: "clientes",
    label: "Clientes y recepción",
    shortLabel: "Clientes",
    description: "Buscar o crear fichas, registrar entradas al gimnasio, consultar asistencia e historial.",
    href: "/panel/clientes",
    navGroup: "dia",
    children: [
      { id: "buscar", label: "Buscar cliente", href: "/panel/clientes" },
      { id: "nuevo", label: "Crear ficha", href: "/panel/clientes?intent=new" },
      { id: "entrada", label: "Registrar entrada", href: "/panel/clientes?intent=checkin" },
      { id: "progreso", label: "Asistencia e historial", href: "/panel/progreso" },
      { id: "importar", label: "Importar clientes", href: "/panel/importar", adminOnly: true },
    ],
  },
  {
    id: "ventas",
    label: "Ventas",
    shortLabel: "Ventas",
    description: "Venta presencial, productos, pedidos online y seguimiento de prospectos.",
    href: "/panel/ventas",
    navGroup: "dia",
    children: [
      { id: "presencial", label: "Venta presencial", href: "/panel/ventas/presencial" },
      { id: "pase-rapido", label: "Pase del día sin ficha", href: "/panel/ventas/pase-rapido" },
      { id: "productos", label: "Venta de productos", href: "/panel/ventas/productos" },
      { id: "online", label: "Pedidos online", href: "/panel/ventas/online" },
      { id: "prospectos", label: "Prospectos", href: "/panel/operacion?tab=leads" },
      { id: "mensajes", label: "Mensajes de contacto", href: "/panel/operacion?tab=messages" },
      { id: "arm", label: "Asistente ARM", href: "/panel/operacion?tab=arm" },
    ],
  },
  {
    id: "caja",
    label: "Caja",
    shortLabel: "Caja",
    description: "Turno, apertura y cierre, arqueo e historial de movimientos.",
    href: "/panel/caja",
    navGroup: "dia",
    children: [
      { id: "turno", label: "Apertura y cierre de turno", href: "/panel/caja?vista=turno" },
      { id: "movimientos", label: "Movimientos de caja", href: "/panel/caja?vista=movimientos" },
      { id: "contingencia", label: "Contingencia (sin internet)", href: "/panel/contingencia" },
    ],
  },
  {
    id: "finanzas",
    label: "Finanzas",
    shortLabel: "Finanzas",
    description: "Cuentas por cobrar, gastos, transferencias e informes.",
    href: "/panel/finanzas",
    navGroup: "gestion",
    children: [
      { id: "cuentas", label: "Cuentas por cobrar", href: "/panel/cuentas" },
      { id: "gastos", label: "Gastos", href: "/panel/gastos" },
      { id: "dinero", label: "Cuentas y transferencias", href: "/panel/administracion/dinero", adminOnly: true },
      { id: "reportes", label: "Informes financieros", href: "/panel/reportes" },
    ],
  },
  {
    id: "clases",
    label: "Clases y reservas",
    shortLabel: "Clases",
    description: "Reservas y asistencia a clases, horarios y mensajes relacionados.",
    href: "/panel/operacion",
    navGroup: "dia",
    children: [
      { id: "reservas", label: "Reservas", href: "/panel/operacion?tab=bookings" },
      { id: "asistencia", label: "Asistencia a clases", href: "/panel/operacion?tab=classes" },
      { id: "horarios", label: "Horarios y calendario", href: "/panel/administracion/horarios", adminOnly: true },
    ],
  },
  {
    id: "inventario",
    label: "Inventario",
    shortLabel: "Inventario",
    description: "Productos, compras, ventas de mostrador y existencias.",
    href: "/panel/productos",
    navGroup: "gestion",
    children: [
      { id: "catalogo", label: "Productos y stock", href: "/panel/productos" },
      { id: "compras", label: "Compras y reposición", href: "/panel/productos?vista=compras" },
    ],
  },
  {
    id: "equipo",
    label: "Equipo",
    shortLabel: "Equipo",
    description: "Personal, roles, entrenadores, asignaciones y accesos.",
    href: "/panel/administracion/equipo",
    navGroup: "equipo",
    adminOnly: true,
    children: [
      { id: "roles", label: "Personal y roles", href: "/panel/administracion/roles", adminOnly: true },
      { id: "entrenadores", label: "Entrenadores y accesos", href: "/panel/administracion/entrenadores", adminOnly: true },
      { id: "asignaciones", label: "Equipo de entrenadores", href: "/panel/administracion/equipo", adminOnly: true },
    ],
  },
  {
    id: "configuracion",
    label: "Configuración",
    shortLabel: "Ajustes",
    description: "Planes, disciplinas, horarios, categorías y tarifas.",
    href: "/panel/administracion",
    navGroup: "equipo",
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
    shortLabel: "Ayuda",
    description: "Guía de uso y herramientas especiales de administración.",
    href: "/panel/ayuda",
    navGroup: "ayuda",
    children: [
      { id: "guia", label: "Guía de uso", href: "/panel/ayuda" },
      { id: "reportes-internos", label: "Reportes internos", href: "/panel/administracion/reportes-internos", adminOnly: true },
      { id: "herramientas", label: "Herramientas especiales", href: "/panel/herramientas", adminOnly: true },
      { id: "entrega", label: "Preparar entrega del sistema", href: "/panel/reset", adminOnly: true },
    ],
  },
  {
    id: "entrenador",
    label: "Mis clientes",
    shortLabel: "Mis clientes",
    description: "Clientes asignados, asistencia y solicitudes de acceso.",
    href: "/panel/entrenador",
    navGroup: "dia",
    trainerOnly: true,
    children: [],
  },
];

export function panelAccess(role: PanelRole, demo = false): PanelAccessLevel {
  if (demo) return "all";
  if (role === "admin" || role === "superadmin") return "all";
  if (role === "cashier") return "finance";
  if (role === "trainer") return "trainer";
  return "none";
}

function formatCashierModule(module: PanelModule): PanelModule {
  const children = module.children.filter((child) => !child.adminOnly);
  if (module.id === "ayuda") {
    return {
      ...module,
      label: "Ayuda",
      description: "Manual de uso paso a paso para tu turno en caja.",
      children: children.map((child) =>
        child.id === "guia" ? { ...child, label: "Manual de caja" } : child,
      ),
    };
  }
  return { ...module, children };
}

function filterCashierModule(
  module: PanelModule,
  permissions: CashierPermissions,
): PanelModule | null {
  if (module.id === "finanzas") {
    const children = module.children
      .filter((child) => {
        if (child.adminOnly) return false;
        if (child.id === "cuentas") return permissions.receivables;
        if (child.id === "gastos") return permissions.expenses;
        if (child.id === "reportes") return permissions.dailyClose;
        return true;
      })
      .map((child) => (child.id === "reportes" ? { ...child, label: "Cierre del día" } : child));
    if (children.length === 0 && !permissions.monthlyResult && !permissions.charts) {
      return null;
    }
    return { ...module, children };
  }
  return formatCashierModule(module);
}

/** Orden operativo para el rol Cajero: prioriza cobro, caja y atención al cliente. */
const CASHIER_MODULE_ORDER = [
  "inicio",
  "ventas",
  "caja",
  "clientes",
  "inventario",
  "clases",
  "finanzas",
  "ayuda",
] as const;

function sortCashierModules(modules: PanelModule[]): PanelModule[] {
  const rank = (id: string) => {
    const idx = (CASHIER_MODULE_ORDER as readonly string[]).indexOf(id);
    return idx === -1 ? CASHIER_MODULE_ORDER.length : idx;
  };
  return [...modules].sort((a, b) => rank(a.id) - rank(b.id));
}

export function visibleModules(
  role: PanelRole,
  demo = false,
  cashierPermissions?: CashierPermissions | null,
): PanelModule[] {
  const access = panelAccess(role, demo);
  if (access === "none") return [];
  if (access === "trainer") {
    return [
      ...PANEL_MODULES.filter((module) => module.trainerOnly).map((module) => ({ ...module, children: [] })),
      ...PANEL_MODULES.filter((module) => module.id === "ayuda").map((module) => ({
        ...module,
        label: "Ayuda",
        description: "Manual de uso paso a paso para entrenadores.",
        children: [],
      })),
    ];
  }
  const isAdmin = access === "all";
  if (!isAdmin && cashierPermissions) {
    return sortCashierModules(
      PANEL_MODULES.filter((module) => !module.trainerOnly && !module.adminOnly)
        .map((module) => filterCashierModule(module, cashierPermissions))
        .filter((module): module is PanelModule => module !== null),
    );
  }
  const list = PANEL_MODULES.filter((module) => !module.trainerOnly && (isAdmin || !module.adminOnly)).map((module) =>
    isAdmin ? { ...module, children: module.children } : formatCashierModule(module),
  );
  return isAdmin ? list : sortCashierModules(list);
}

export const BOTTOM_NAV_IDS = ["inicio", "clientes", "ventas", "caja"] as const;
/** En el rol cajero, clases, inventario y ayuda siguen en el menú lateral para dejar limpia la barra inferior. */
export const CASHIER_SECONDARY_NAV_IDS = ["clases", "inventario", "ayuda"] as const;

export function bottomNavTabs(modules: PanelModule[]): PanelModule[] {
  return modules.filter((module) => (BOTTOM_NAV_IDS as readonly string[]).includes(module.id));
}
export function bottomNavRest(modules: PanelModule[], role?: PanelRole): PanelModule[] {
  const hiddenForCashier = role === "cashier" ? (CASHIER_SECONDARY_NAV_IDS as readonly string[]) : [];
  return modules.filter(
    (module) =>
      !(BOTTOM_NAV_IDS as readonly string[]).includes(module.id) &&
      !hiddenForCashier.includes(module.id),
  );
}

/** La ruta más específica gana; los query params apuntan a pestañas internas. */
export function activeModuleId(pathname: string, modules: PanelModule[]): string | null {
  const [path, query = ""] = pathname.split("?", 2);
  let best: { id: string; score: number; root: boolean } | null = null;
  for (const navModule of modules) {
    const candidates = [navModule.href, ...navModule.children.map((child) => child.href)];
    for (let index = 0; index < candidates.length; index += 1) {
      const [candidatePath, candidateQuery] = candidates[index].split("?", 2);
      const pathMatches = candidatePath === "/panel"
        ? path === candidatePath
        : path === candidatePath || path.startsWith(candidatePath + "/");
      if (!pathMatches || (candidateQuery && candidateQuery !== query)) continue;
      const score = candidatePath.length + (candidateQuery?.length ?? 0);
      const root = index === 0;
      if (!best || score > best.score || (score === best.score && root && !best.root)) {
        best = { id: navModule.id, score, root };
      }
    }
  }
  return best?.id ?? null;
}
