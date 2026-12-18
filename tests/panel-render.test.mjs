import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const dataUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;

// Compila los componentes reales; sólo sustituye fronteras externas de Next/datos/contexto.
// No requiere claves, navegador ni servidor de producción.
function loader(overrides = {}) {
  const modules = new Map();
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
      fileName: path,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText.replace(/from "([^"]+)"/g, (_, name) => {
      if (name in overrides) return `from ${JSON.stringify(dataUrl(overrides[name]))}`;
      if (name.startsWith("@/") || name.startsWith(".")) {
        const base = name.startsWith("@/") ? resolve(root, name.slice(2)) : resolve(dirname(path), name);
        const file = [base + ".ts", base + ".tsx", base + "/index.ts"].find(existsSync);
        if (!file) throw new Error(`No se pudo resolver ${name}`);
        return `from ${JSON.stringify(load(file))}`;
      }
      return `from ${JSON.stringify(import.meta.resolve(name.startsWith("next/") ? name + ".js" : name))}`;
    });
    const url = dataUrl(compiled);
    modules.set(path, url);
    return url;
  }
  return async (path) => import(load(resolve(root, path)));
}

const dict = (await loader()("i18n/dictionaries/es.ts")).default;
const dictionary = `export const useDictionary = () => ({ locale: "es", dict: ${JSON.stringify(dict)} });`;
const navigation = `export const usePathname = () => "/es/panel";
export const useSearchParams = () => new URLSearchParams();
export const useRouter = () => ({ refresh() {}, push() {} });
export function redirect(path) { throw new Error("REDIRECT:" + path); }
export function notFound() { throw new Error("NOT_FOUND"); }`;
const baseUser = {
  id: "00000000-0000-4000-8000-000000000001", email: "test@example.com", fullName: "Admin de prueba",
  role: "admin", mfa: "ok", profileStatus: "ready", isDemo: false,
};

const defaultCashierPermissions = {
  dailyClose: true, monthlyResult: true, charts: true, accountBalances: true, expenses: true, receivables: true, void: false,
};
const allOffCashierPermissions = {
  dailyClose: false, monthlyResult: false, charts: false, accountBalances: false, expenses: false, receivables: false, void: false,
};

function context(user, { cashierPermissions = defaultCashierPermissions, summary = {}, recentTransactions = [] } = {}) {
  const cashSummary = {
    incomeToday: 0, expenseToday: 0, netToday: 0, txToday: 0,
    incomeMonth: 0, expenseMonth: 0, netMonth: 0, txMonth: 0,
    pendingInvoices: null, openRegister: null, ...summary,
  };
  return {
    "@/components/providers/dictionary-provider": dictionary,
    "next/navigation": navigation,
    "next/image": `import React from ${JSON.stringify(import.meta.resolve("react"))}; export default function Image({ fill, priority, sizes, ...props }) { return React.createElement("img", props); }`,
    "@/lib/supabase/env": "export const isSupabaseConfigured = true;export const DEMO_MODE=false;export const CONFIGURATION_UNAVAILABLE=false;",
    "@/lib/data/queries": `
      export const getCurrentUser = async () => (${JSON.stringify(user)});
      export const countMembers = async () => 0;
      export const getAllBookings = async () => [];
      export const getClasses = async () => [];
      export const getContactMessages = async () => [];
      export const getSessionsForWeek = async () => ({ sessions: [] });
      export const getCashierPermissions = async () => (${JSON.stringify(cashierPermissions)});
      export const getCashierPermissionsAdmin = async () => (${JSON.stringify(cashierPermissions)});
      export const getCashSummary = async () => (${JSON.stringify(cashSummary)});
      export const getDailyCash = async () => [];
      export const getMonthlyPnl = async () => [];
      export const getRecentTransactions = async () => (${JSON.stringify(recentTransactions)});
      export const getTrainerAccessAdmin = async () => ({ enabled: false, requests: [], personalTraining: [], trainerShifts: [] });
      export const getProfilesForRoles = async () => [];
      export const getRoleChanges = async () => [];
      export const getStaffMembers = async () => [];
      export const getStaffAudit = async () => [];
      export const getAssignableClients = async () => [];`,
    "@/lib/trainers/shift-control-server": `export const getTrainerShiftControlAdmin = async () => ({ settings: { morningStart: "06:00", morningEnd: "13:00", eveningStart: "13:00", eveningEnd: "21:00", applySaturdays: false }, exceptions: [], events: [], thermometer: [], floorActivity: [], clientPatterns30d: {}, monthLabel: "diciembre 2026", todayLocal: "2026-12-17" });`,
    "@/components/providers/app-provider": `export const useApp = () => ({ user: ${JSON.stringify(user)}, cashierPermissions: ${JSON.stringify(user?.role === "cashier" ? cashierPermissions : null)}, isDemo: false, hydrated: true, signOut() {}, toast() {} });`,
  };
}

test("render real admin: inicio con arquitectura de módulos y navegación coherente", async () => {
  const load = loader(context({ ...baseUser, role: "admin" }));
  const { default: Page } = await load("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("Resumen del gimnasio"));
  assert.ok(html.includes("Administrador"));
  assert.ok(html.includes('href="/es/panel/finanzas"'));
  assert.ok(html.includes('href="/es/panel/caja"'));
  assert.ok(html.includes('href="/es/panel/ventas"'));
  assert.ok(html.includes('href="/es/panel/ventas/presencial"'));
  assert.ok(html.includes('href="/es/panel/operacion"'));
  assert.ok(html.includes('href="/es/panel/administracion"'));
  assert.ok(html.includes('href="/es/panel/herramientas"'));
  assert.ok(html.includes('href="/es/panel/administracion/roles"'));
  assert.ok(html.includes("Reservas y asistencia"));
  assert.ok(html.includes("Actividad digital"));
  assert.ok(html.includes("Centro de control"));
  assert.ok(!html.includes(dict.admin.noAccess));
  const { SideNav } = await load("components/layout/side-nav.tsx");
  const menu = renderToStaticMarkup(createElement(SideNav, { open: true, onClose() {} }));
  assert.ok(menu.includes('href="/es/panel"'));
  assert.ok(menu.includes("Panel de gestión"));
  assert.ok(menu.includes("Ventas"));
  assert.ok(menu.includes("Caja"));
  const { SiteShell } = await load("components/layout/site-shell.tsx");
  const shell = renderToStaticMarkup(createElement(SiteShell, { footer: null }, "ok"));
  assert.ok(!shell.includes('data-panel-theme="cashier"'));
});

test("permisos de caja viven en Personal y roles y Entrenadores enlaza hacia allí", async () => {
  const load = loader(context({ ...baseUser, role: "superadmin" }, { cashierPermissions: allOffCashierPermissions }));
  const { default: RolesPage } = await load("app/[locale]/panel/administracion/roles/page.tsx");
  const rolesHtml = renderToStaticMarkup(await RolesPage({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(rolesHtml.includes('id="permisos-caja"'));
  assert.equal((rolesHtml.match(/id="cashier-permission-/g) ?? []).length, 7);

  const { default: TrainersPage } = await load("app/[locale]/panel/administracion/entrenadores/page.tsx");
  const trainersHtml = renderToStaticMarkup(await TrainersPage({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(trainersHtml.includes('href="/es/panel/administracion/roles#permisos-caja"'));
  assert.equal((trainersHtml.match(/id="cashier-permission-/g) ?? []).length, 0);
});

test("render real ventas: separa venta presencial, mostrador, pedidos online y seguimiento", async () => {
  const load = loader(context({ ...baseUser, role: "admin" }));
  const { default: Page } = await load("app/[locale]/panel/ventas/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("¿Qué tipo de venta vas a atender?"));
  assert.ok(html.includes("href=\"/es/panel/ventas/presencial\""));
  assert.ok(html.includes("href=\"/es/panel/ventas/pase-rapido\""));
  assert.ok(html.includes("href=\"/es/panel/ventas/productos\""));
  assert.ok(html.includes("href=\"/es/panel/ventas/online\""));

  const { default: InPersonPage } = await load("app/[locale]/panel/ventas/presencial/page.tsx");
  const inPerson = renderToStaticMarkup(await InPersonPage({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(inPerson.includes("Inicia la atención"));
  assert.ok(inPerson.includes("Cliente registrado"));
  assert.ok(inPerson.includes("Pase del día sin ficha"));
  assert.ok(!inPerson.includes("Cobrar pase y registrar entrada"));
  assert.ok(inPerson.includes("href=\"/es/panel/clientes?intent=sale\""));
  assert.ok(inPerson.includes("href=\"/es/panel/clientes?intent=new-sale\""));
  assert.ok(inPerson.includes("href=\"/es/panel/ventas/pase-rapido\""));
  assert.ok(inPerson.includes("href=\"/es/panel/ventas/productos\""));
  assert.ok(inPerson.includes("href=\"/es/panel/clientes?intent=checkin\""));
});

test("render real cashier sin turno abierto: muestra sólo bienvenida neón, reloj e Iniciar turno", async () => {
  const load = loader(context({ ...baseUser, fullName: "Sofía López", role: "cashier" }, { cashierPermissions: allOffCashierPermissions }));
  const { default: Page } = await load("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("Bienvenida"));
  assert.ok(html.includes("Sofía"));
  assert.ok(html.includes("Iniciar turno"));
  assert.ok(html.includes("Managua, Nicaragua"));
  assert.ok(html.includes("/images/cashier-dashboard-hero.jpg"));
  assert.ok(html.includes('href="/es/offline"'));
  assert.ok(html.includes('href="/es/mi-cuenta"'));
  assert.ok(!html.includes("Buen turno"));
  assert.ok(!html.includes('href="/es/panel/ventas/presencial"'));
  assert.ok(!html.includes("Cobrado en este turno"));

  const { default: Layout } = await load("app/[locale]/panel/layout.tsx");
  const gated = renderToStaticMarkup(await Layout({
    params: Promise.resolve({ locale: "es" }),
    children: createElement("div", null, "CONTENIDO_PRIVADO"),
  }));
  assert.ok(gated.includes("Iniciar turno"));
  assert.ok(!gated.includes("CONTENIDO_PRIVADO"));
});

test("render real cashier cuando otra persona dejó un turno abierto: bloquea sin mostrar montos", async () => {
  const otherId = "00000000-0000-4000-8000-000000000099";
  const load = loader(context(
    { ...baseUser, fullName: "Ana Ruiz", role: "cashier" },
    {
      cashierPermissions: allOffCashierPermissions,
      summary: {
        openRegister: {
          id: "shift-1",
          openedAt: "2026-12-16T14:00:00.000Z",
          openingAmount: 0,
          openedById: otherId,
          openedByName: "Sofía López",
        },
      },
    },
  ));
  const { default: Page } = await load("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("Hay un turno abierto sin cerrar"));
  assert.ok(html.includes("Sofía López"));
  assert.ok(!html.includes("Iniciar turno"));
  assert.ok(!html.includes('href="/es/panel/ventas/presencial"'));
});

test("render real cashier con turno propio abierto y sin permisos extra: Mostrador limpio y aislado", async () => {
  const ownShift = {
    id: "shift-own",
    openedAt: "2026-12-16T14:00:00.000Z",
    openingAmount: 1000,
    openedById: baseUser.id,
    openedByName: "Conexia X",
  };
  const load = loader(context(
    { ...baseUser, fullName: "Conexia X", role: "cashier" },
    {
      cashierPermissions: allOffCashierPermissions,
      summary: { incomeToday: 60, expenseToday: 0, netToday: 60, txToday: 1, openRegister: ownShift },
      recentTransactions: [
        {
          id: "tx-1",
          occurredAt: "2026-12-16T14:15:00.000Z",
          direction: "income",
          status: "completed",
          amount: 60,
          currency: "NIO",
          fxRate: 36.6243,
          baseAmount: 60,
          paymentMethodId: "efectivo_nio",
          accountId: "caja_fuerte_nio",
          memberId: null,
          memberName: "Cliente Turno",
          invoiceId: null,
          expenseCategoryId: null,
          concept: "Pase del día",
          notes: null,
          createdBy: baseUser.id,
        },
      ],
    },
  ));
  const { default: Page } = await load("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("Mostrador de turno"));
  assert.ok(html.includes("Cajero"));
  assert.ok(!html.includes(">cashier<"));
  assert.ok(!html.includes("Buen turno"));
  assert.ok(html.includes("Turno abierto"));
  assert.ok(html.includes("Cobrado en este turno"));
  assert.ok(html.includes("Movimientos de este turno"));
  assert.ok(html.includes("Pase del día"));
  assert.ok(!html.includes("Egresos del turno"));
  assert.ok(html.includes('href="/es/panel/ventas/presencial"'));
  assert.ok(html.includes('href="/es/panel/clientes?intent=checkin"'));
  assert.ok(html.includes('href="/es/panel/caja?vista=turno"'));
  assert.ok(html.includes('href="/es/panel/caja?vista=movimientos"'));
  assert.ok(html.includes('href="/es/panel/contingencia"'));
  assert.ok(html.includes('href="/es/offline"'));
  assert.ok(html.includes("/images/cashier-dashboard-hero.jpg"));
  assert.ok(html.includes("Agenda de hoy"));
  assert.ok(html.includes('action="/es/panel/clientes"'));
  assert.ok(html.includes('name="q"'));
  assert.ok(!html.includes("Resumen del gimnasio"));
  assert.ok(!html.includes("Pulso financiero"));
  assert.ok(!html.includes("Reservas y asistencia"));
  assert.ok(!html.includes("Actividad digital"));
  assert.ok(!html.includes('href="/es/panel/finanzas"'));
  assert.ok(!html.includes('href="/es/panel/cuentas"'));
  assert.ok(!html.includes('href="/es/panel/gastos"'));
  assert.ok(!html.includes('href="/es/panel/reportes"'));
  assert.ok(!html.includes('href="/es/panel/administracion"'));
  assert.ok(!html.includes('href="/es/panel/herramientas"'));
  assert.ok(!html.includes(dict.admin.noAccess));

  const { SideNav } = await load("components/layout/side-nav.tsx");
  const menu = renderToStaticMarkup(createElement(SideNav, { open: true, onClose() {} }));
  assert.ok(menu.includes("Mostrador · Caja"));
  assert.ok(menu.includes("cashier-sidebar"));
  assert.ok(!menu.includes('href="/es/panel/finanzas"'));

  const { PanelBottomNav } = await load("components/admin/panel-bottom-nav.tsx");
  const { visibleModules } = await load("lib/admin/modules.ts");
  const bottom = renderToStaticMarkup(createElement(PanelBottomNav, {
    modules: visibleModules("cashier", false, allOffCashierPermissions),
    role: "cashier",
  }));
  assert.ok(bottom.includes("cashier-dock"));
  assert.ok(!bottom.includes("Abrir más módulos"));

  const { SiteShell } = await load("components/layout/site-shell.tsx");
  const shell = renderToStaticMarkup(createElement(SiteShell, { footer: null }, "ok"));
  assert.ok(shell.includes('data-panel-theme="cashier"'));
});

test("render real cashier con cuentas por cobrar y turno propio abierto: muestra sólo lo habilitado", async () => {
  const perms = { ...allOffCashierPermissions, receivables: true };
  const load = loader(context(
    { ...baseUser, fullName: "Conexia X", role: "cashier" },
    {
      cashierPermissions: perms,
      summary: {
        sourceModel: "bank_accounts_split",
        openRegisterCount: 1,
        pendingInvoices: 2,
        openRegister: {
          id: "shift-own",
          openedAt: "2026-12-16T14:00:00.000Z",
          openingAmount: 500,
          openedById: baseUser.id,
          openedByName: "Conexia X",
        },
      },
    },
  ));
  const { default: Page } = await load("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("Turno abierto"));
  assert.ok(html.includes('href="/es/panel/cuentas"'));
  assert.ok(html.includes('href="/es/panel/finanzas"'));
  assert.ok(!html.includes('href="/es/panel/gastos"'));
  assert.ok(!html.includes('href="/es/panel/reportes"'));

  const { PanelBottomNav } = await load("components/admin/panel-bottom-nav.tsx");
  const { visibleModules } = await load("lib/admin/modules.ts");
  const bottom = renderToStaticMarkup(createElement(PanelBottomNav, {
    modules: visibleModules("cashier", false, perms),
    role: "cashier",
  }));
  assert.ok(bottom.includes("Abrir más módulos"));
});

test("CashTodayStrip oculta Salió y Neto cuando showExpenses es false", async () => {
  const load = loader(context({ ...baseUser, role: "admin" }));
  const { CashTodayStrip } = await load("components/admin/dashboard-overview.tsx");
  const summary = { incomeToday: 500, expenseToday: 120, netToday: 380, txToday: 3 };
  const hidden = renderToStaticMarkup(createElement(CashTodayStrip, { summary, showExpenses: false }));
  assert.ok(hidden.includes("Entró"));
  assert.ok(!hidden.includes("Salió"));
  assert.ok(!hidden.includes("Neto"));
  const shown = renderToStaticMarkup(createElement(CashTodayStrip, { summary }));
  assert.ok(shown.includes("Salió"));
  assert.ok(shown.includes("Neto"));
});

test("render real member: denegado y sin Panel en el menú", async () => {
  const load = loader(context({ ...baseUser, role: "member" }));
  const { default: Page } = await load("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes(dict.admin.noAccess));
  assert.ok(!html.includes("Caja y cuentas"));
  const { SideNav } = await load("components/layout/side-nav.tsx");
  const menu = renderToStaticMarkup(createElement(SideNav, { open: true, onClose() {} }));
  assert.ok(!menu.includes('href="/es/panel"'));
});

test("perfil con error: diagnóstico, no falsa denegación ni tarjetas privadas", async () => {
  const { default: Page } = await loader(context({ ...baseUser, role: null, profileStatus: "error" }))("app/[locale]/panel/page.tsx");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(html.includes("No pudimos verificar tu perfil"));
  assert.ok(html.includes(baseUser.id));
  assert.ok(!html.includes(dict.admin.noAccess));
  assert.ok(!html.includes("Caja y cuentas"));
});

test("sin sesión: /panel redirige a ingresar", async () => {
  const { default: Page } = await loader(context(null))("app/[locale]/panel/page.tsx");
  await assert.rejects(Page({ params: Promise.resolve({ locale: "es" }) }), /REDIRECT:\/es\/ingresar/);
});

for (const locale of ["es", "en"]) {
  test(`/${locale}/admin redirige al panel con su guard`, async () => {
    const { default: Page } = await loader({ "next/navigation": navigation })("app/[locale]/admin/page.tsx");
    await assert.rejects(Page({ params: Promise.resolve({ locale }) }), new RegExp(`REDIRECT:/${locale}/panel`));
  });
}

test("cashier sin MFA (not_required) exige turno abierto y entra a /panel/ventas; admin sin MFA sigue redirigido", async () => {
  const cashierClosed = loader(context(
    { ...baseUser, fullName: "Caja Prueba", role: "cashier", mfa: "not_required" },
    { cashierPermissions: allOffCashierPermissions, summary: { openRegister: null } },
  ));
  const { default: Layout } = await cashierClosed("app/[locale]/panel/layout.tsx");
  const gated = renderToStaticMarkup(await Layout({
    params: Promise.resolve({ locale: "es" }),
    children: createElement("div", null, "CONTENIDO_PRIVADO"),
  }));
  assert.ok(gated.includes("Iniciar turno"));
  assert.ok(!gated.includes("CONTENIDO_PRIVADO"));

  const { default: Ventas } = await cashierClosed("app/[locale]/panel/ventas/page.tsx");
  const ventasHtml = renderToStaticMarkup(await Ventas({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(ventasHtml.includes("¿Qué tipo de venta vas a atender?"));

  const adminNoMfa = loader(context({ ...baseUser, role: "admin", mfa: "verify" }));
  const { default: VentasAdmin } = await adminNoMfa("app/[locale]/panel/ventas/page.tsx");
  await assert.rejects(VentasAdmin({ params: Promise.resolve({ locale: "es" }) }), /REDIRECT:\/es\/mi-cuenta/);
});
