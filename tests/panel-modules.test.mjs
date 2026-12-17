import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PANEL_MODULES,
  PANEL_NAV_GROUPS,
  activeModuleId,
  bottomNavRest,
  bottomNavTabs,
  panelAccess,
  visibleModules,
} from "../src/lib/admin/modules.ts";
import { CASHIER_PERMISSIONS_ALL, CASHIER_PERMISSIONS_OFF } from "../src/lib/finance/cashier-permissions.ts";

const ids = (mods) => mods.map((module) => module.id);
const childIds = (mods, id) => mods.find((module) => module.id === id)?.children.map((child) => child.id) ?? [];

test("admin ve las áreas organizadas y las tareas de cada módulo", () => {
  const modules = visibleModules("admin");
  assert.deepEqual(ids(modules), ["inicio", "clientes", "ventas", "caja", "finanzas", "clases", "inventario", "equipo", "configuracion", "ayuda"]);
  assert.deepEqual(childIds(modules, "clientes"), ["buscar", "nuevo", "entrada", "progreso", "importar"]);
  assert.deepEqual(childIds(modules, "ventas"), ["presencial", "pase-rapido", "productos", "online", "prospectos", "mensajes", "arm"]);
  assert.deepEqual(childIds(modules, "caja"), ["turno", "movimientos", "contingencia"]);
  assert.deepEqual(childIds(modules, "finanzas"), ["cuentas", "gastos", "dinero", "reportes"]);
  assert.deepEqual(childIds(modules, "inventario"), ["catalogo", "compras"]);
  assert.equal(PANEL_NAV_GROUPS.length, 4);
  assert.equal(modules.find((module) => module.id === "ventas")?.children[0]?.href, "/panel/ventas/presencial");
});

test("superadmin tiene la misma estructura administrativa; trainer sigue separado", () => {
  assert.deepEqual(ids(visibleModules("superadmin")), ids(visibleModules("admin")));
  assert.equal(panelAccess("superadmin"), "all");
  assert.equal(ids(visibleModules("superadmin")).includes("entrenador"), false);
  const trainer = visibleModules("trainer");
  assert.deepEqual(ids(trainer), ["entrenador", "ayuda"]);
  assert.deepEqual(trainer[0].children, []);
  assert.deepEqual(trainer[1].children, []);
  assert.equal(trainer[1].label, "Ayuda");
  assert.equal(panelAccess("trainer"), "trainer");
});

test("cajero encuentra atención, ventas, caja, inventario y ayuda pero no administración", () => {
  const modules = visibleModules("cashier");
  assert.deepEqual(ids(modules), ["inicio", "ventas", "caja", "clientes", "inventario", "clases", "finanzas", "ayuda"]);
  assert.deepEqual(childIds(modules, "clientes"), ["buscar", "nuevo", "entrada", "progreso"]);
  assert.deepEqual(childIds(modules, "ventas"), ["presencial", "pase-rapido", "productos", "online", "prospectos", "mensajes", "arm"]);
  assert.deepEqual(childIds(modules, "finanzas"), ["cuentas", "gastos", "reportes"]);
  assert.deepEqual(childIds(modules, "caja"), ["turno", "movimientos", "contingencia"]);
  assert.deepEqual(childIds(modules, "ayuda"), ["guia"]);
  assert.equal(modules.find((module) => module.id === "ayuda")?.label, "Ayuda");
  assert.equal(modules.some((module) => module.id === "configuracion" || module.id === "equipo"), false);
  assert.equal(panelAccess("cashier"), "finance");
});

test("miembro, visitante y staff retirado no descubren módulos", () => {
  assert.deepEqual(visibleModules("member"), []);
  assert.deepEqual(visibleModules(null), []);
  assert.deepEqual(visibleModules("staff"), []);
  assert.equal(panelAccess("member"), "none");
});

test("modo demo deja explorar toda la arquitectura", () => {
  assert.deepEqual(ids(visibleModules(null, true)), ids(visibleModules("admin")));
});

test("la sección activa identifica ruta raíz, ruta hija, query interna y anidamiento", () => {
  const modules = visibleModules("admin");
  assert.equal(activeModuleId("/panel", modules), "inicio");
  assert.equal(activeModuleId("/panel/clientes", modules), "clientes");
  assert.equal(activeModuleId("/panel/clientes?intent=checkin", modules), "clientes");
  assert.equal(activeModuleId("/panel/ventas/presencial", modules), "ventas");
  assert.equal(activeModuleId("/panel/ventas/pase-rapido", modules), "ventas");
  assert.equal(activeModuleId("/panel/operacion?tab=leads", modules), "ventas");
  assert.equal(activeModuleId("/panel/operacion?tab=arm", modules), "ventas");
  assert.equal(activeModuleId("/panel/operacion?tab=classes", modules), "clases");
  assert.equal(activeModuleId("/panel/administracion/roles", modules), "equipo");
  assert.equal(activeModuleId("/panel/contingencia", modules), "caja");
  assert.equal(activeModuleId("/panel/otra-cosa", modules), null);
  assert.equal(activeModuleId("/panel/cajas", modules), null);
});

test("barra inferior mantiene cuatro accesos diarios y Más para administración", () => {
  const admin = visibleModules("admin");
  assert.deepEqual(bottomNavTabs(admin).map((module) => module.id), ["inicio", "clientes", "ventas", "caja"]);
  assert.deepEqual(bottomNavRest(admin).map((module) => module.id), ["finanzas", "clases", "inventario", "equipo", "configuracion", "ayuda"]);

  const cashier = visibleModules("cashier");
  assert.deepEqual(bottomNavTabs(cashier).map((module) => module.id), ["inicio", "ventas", "caja", "clientes"]);
  assert.deepEqual(bottomNavRest(cashier).map((module) => module.id), ["inventario", "clases", "finanzas", "ayuda"]);
  assert.deepEqual(bottomNavTabs(visibleModules("trainer")), []);
  assert.deepEqual(bottomNavRest(visibleModules("trainer")).map((module) => module.id), ["entrenador", "ayuda"]);
});

test("cajero filtra Finanzas y sus submódulos según los 7 permisos activos", () => {
  const allOff = visibleModules("cashier", false, CASHIER_PERMISSIONS_OFF);
  assert.deepEqual(ids(allOff), ["inicio", "ventas", "caja", "clientes", "inventario", "clases", "ayuda"]);
  assert.equal(allOff.some((m) => m.id === "finanzas"), false);
  assert.deepEqual(bottomNavRest(allOff, "cashier"), []);

  const receivablesOnly = visibleModules("cashier", false, { ...CASHIER_PERMISSIONS_OFF, receivables: true });
  assert.ok(ids(receivablesOnly).includes("finanzas"));
  assert.deepEqual(childIds(receivablesOnly, "finanzas"), ["cuentas"]);
  assert.deepEqual(bottomNavRest(receivablesOnly, "cashier").map((m) => m.id), ["finanzas"]);

  const closeOnly = visibleModules("cashier", false, { ...CASHIER_PERMISSIONS_OFF, dailyClose: true });
  const reportes = closeOnly.find((m) => m.id === "finanzas")?.children.find((c) => c.id === "reportes");
  assert.equal(reportes?.label, "Cierre del día");

  const chartsOnly = visibleModules("cashier", false, { ...CASHIER_PERMISSIONS_OFF, charts: true });
  assert.ok(ids(chartsOnly).includes("finanzas"));
  assert.deepEqual(childIds(chartsOnly, "finanzas"), []);

  const allOn = visibleModules("cashier", false, CASHIER_PERMISSIONS_ALL);
  assert.deepEqual(childIds(allOn, "finanzas"), ["cuentas", "gastos", "reportes"]);

  // Admin y superadmin nunca se ven recortados aunque se pasen permisos apagados.
  assert.deepEqual(ids(visibleModules("admin", false, CASHIER_PERMISSIONS_OFF)), ids(visibleModules("admin")));
  assert.deepEqual(ids(visibleModules("superadmin", false, CASHIER_PERMISSIONS_OFF)), ids(visibleModules("admin")));
});

test("cada ruta del catálogo tiene destino existente en el app router", async () => {
  const { existsSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const root = resolve("src/app/[locale]");
  for (const navModule of PANEL_MODULES) {
    const hrefs = [navModule.href, ...navModule.children.map((child) => child.href)];
    for (const href of hrefs) {
      const path = href.split("?")[0].replace(/^\//, "");
      assert.ok(existsSync(resolve(root, `${path}/page.tsx`)), `${navModule.id}: ruta ${href} debe existir`);
    }
  }
});
