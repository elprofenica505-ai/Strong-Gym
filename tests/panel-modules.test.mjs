import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { activeModuleId, bottomNavRest, bottomNavTabs, panelAccess, visibleModules } from "../src/lib/admin/modules.ts";

const ids = (mods) => mods.map((m) => m.id);
const childIds = (mods, id) => mods.find((m) => m.id === id)?.children.map((c) => c.id) ?? [];
const expectedAdminIds = ["inicio", "clientes", "ventas", "caja", "finanzas", "clases", "inventario", "equipo", "configuracion", "ayuda"];

test("administrador ve el mapa de navegación acordado y todas sus tareas", () => {
  const mods = visibleModules("admin");
  assert.deepEqual(ids(mods), expectedAdminIds);
  assert.deepEqual(childIds(mods, "clientes"), ["progreso", "medidas", "importar"]);
  assert.deepEqual(childIds(mods, "ventas"), ["presencial", "producto-particular", "online", "prospectos", "mensajes"]);
  assert.deepEqual(childIds(mods, "finanzas"), ["cuentas", "gastos", "dinero", "reportes"]);
  assert.deepEqual(childIds(mods, "clases"), ["reservas", "horarios"]);
  assert.deepEqual(childIds(mods, "inventario"), ["productos"]);
  assert.deepEqual(childIds(mods, "equipo"), ["roles", "entrenadores", "asignaciones"]);
  assert.deepEqual(childIds(mods, "configuracion"), ["disciplinas", "planes", "tarifas", "categorias"]);
  assert.deepEqual(childIds(mods, "ayuda"), ["herramientas", "guia"]);
});

test("cada destino del catálogo tiene una página real", () => {
  const appRoot = fileURLToPath(new URL("../src/app/[locale]", import.meta.url));
  for (const section of visibleModules("admin")) {
    for (const href of [section.href, ...section.children.map((child) => child.href)]) {
      const route = href.split("?")[0];
      const page = resolve(appRoot, `${route.slice(1)}/page.tsx`);
      assert.ok(existsSync(page), `${href} debe tener página (${page})`);
    }
  }
});

test("superadministrador ve los mismos módulos que administrador", () => {
  const mods = visibleModules("superadmin");
  assert.deepEqual(ids(mods), expectedAdminIds);
  assert.equal(panelAccess("superadmin"), "all");
  assert.equal(ids(mods).includes("entrenador"), false);
});

test("caja conserva acceso a sus módulos y no ve áreas exclusivas de administración", () => {
  const mods = visibleModules("cashier");
  assert.deepEqual(ids(mods), ["inicio", "clientes", "ventas", "caja", "finanzas", "clases", "inventario"]);
  assert.deepEqual(childIds(mods, "finanzas"), ["cuentas", "gastos", "reportes"]);
  assert.equal(mods.some((m) => m.id === "equipo" || m.id === "configuracion" || m.id === "ayuda"), false);
});

test("entrenador ve sólo su módulo; cliente y visitante no ven módulos", () => {
  const mods = visibleModules("trainer");
  assert.deepEqual(ids(mods), ["entrenador"]);
  assert.deepEqual(mods[0].children, []);
  assert.equal(panelAccess("trainer"), "trainer");
  assert.deepEqual(visibleModules("member"), []);
  assert.deepEqual(visibleModules(null), []);
  assert.equal(panelAccess("member"), "none");
});

test("rol staff retirado no tiene acceso y entrenador no aparece a otros roles", () => {
  assert.deepEqual(visibleModules("staff"), []);
  assert.equal(ids(visibleModules("admin")).includes("entrenador"), false);
  assert.equal(ids(visibleModules("cashier")).includes("entrenador"), false);
});

test("modo demo muestra todo el mapa aunque no haya sesión", () => {
  assert.deepEqual(ids(visibleModules(null, true)), expectedAdminIds);
});

test("el módulo activo se determina por ruta, con coincidencia exacta ante rutas compartidas", () => {
  const mods = visibleModules("admin");
  assert.equal(activeModuleId("/panel", mods), "inicio");
  assert.equal(activeModuleId("/panel/caja", mods), "caja");
  assert.equal(activeModuleId("/panel/finanzas", mods), "finanzas");
  assert.equal(activeModuleId("/panel/administracion/roles", mods), "equipo");
  assert.equal(activeModuleId("/panel/clientes", mods), "clientes");
  assert.equal(activeModuleId("/panel/operacion", mods), "clases");
  assert.equal(activeModuleId("/panel/operacion?tab=bookings", mods), "clases");
  assert.equal(activeModuleId("/panel/operacion?tab=leads", mods), "ventas");
  assert.equal(activeModuleId("/panel/operacion?tab=messages", mods), "ventas");
  assert.equal(activeModuleId("/panel/otra-cosa", mods), null);
  assert.equal(activeModuleId("/panel/cajas", mods), null);
});

test("la barra móvil deja Inicio, Clientes, Ventas y Caja a un toque y oculta todo bajo Más", () => {
  const admin = visibleModules("admin");
  assert.deepEqual(bottomNavTabs(admin).map((m) => m.id), ["inicio", "clientes", "ventas", "caja"]);
  assert.deepEqual(bottomNavRest(admin).map((m) => m.id), ["finanzas", "clases", "inventario", "equipo", "configuracion", "ayuda"]);
  const cashier = visibleModules("cashier");
  assert.deepEqual(bottomNavTabs(cashier).map((m) => m.id), ["inicio", "clientes", "ventas", "caja"]);
  assert.deepEqual(bottomNavRest(cashier).map((m) => m.id), ["finanzas", "clases", "inventario"]);
  assert.deepEqual(bottomNavTabs(visibleModules("trainer")), []);
  assert.deepEqual(bottomNavRest(visibleModules("trainer")).map((m) => m.id), ["entrenador"]);
});
