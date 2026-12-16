import test from "node:test";
import assert from "node:assert/strict";
import {
  bottomNavTabs,
  visibleModules,
} from "../src/lib/admin/modules.ts";
import {
  buildSearchIndex,
  normalizeSearch,
  searchEntries,
} from "../src/lib/admin/search-index.ts";
import { CASHIER_PERMISSIONS_OFF } from "../src/lib/finance/cashier-permissions.ts";

const entry = (id, label, keywords = "", group = "") => ({
  id,
  label,
  href: `/${id}`,
  group,
  keywords,
});

test("normaliza acentos y mayúsculas", () => {
  assert.equal(normalizeSearch("  Facturación  "), "facturacion");
  assert.equal(normalizeSearch("Clientes"), "clientes");
  assert.equal(normalizeSearch("Órdenes de trabajo"), "ordenes de trabajo");
});

test("un miembro sin panel no busca nada", () => {
  assert.deepEqual(buildSearchIndex("member"), []);
  assert.deepEqual(buildSearchIndex(null), []); // sin sesión y sin demo
});

test("el índice respeta los permisos por rol", () => {
  const adminIds = buildSearchIndex("admin").map((e) => e.id);
  assert.ok(adminIds.includes("clientes"), "admin ve Clientes");
  assert.ok(adminIds.includes("finanzas"), "admin ve Finanzas");
  assert.ok(adminIds.includes("equipo.roles"), "admin ve Roles dentro de Equipo");

  const trainerIds = buildSearchIndex("trainer").map((e) => e.id);
  assert.ok(trainerIds.includes("entrenador"), "entrenador ve su panel");
  assert.ok(!trainerIds.includes("finanzas"), "entrenador no ve Finanzas");
  assert.ok(!trainerIds.includes("clientes"), "entrenador no ve Clientes");
  assert.ok(!trainerIds.includes("equipo.roles"), "entrenador no ve Roles");

  const cashierIds = buildSearchIndex("cashier").map((e) => e.id);
  assert.ok(cashierIds.includes("finanzas"), "cajero ve Finanzas");
  assert.ok(!cashierIds.includes("entrenador"), "cajero no ve Entrenamiento");
  assert.ok(!cashierIds.includes("equipo.roles"), "cajero no ve Roles");

  const cashierOffIds = buildSearchIndex("cashier", false, CASHIER_PERMISSIONS_OFF).map((e) => e.id);
  assert.ok(!cashierOffIds.includes("finanzas"), "cajero sin permisos no ve Finanzas en búsqueda");
  assert.ok(!cashierOffIds.includes("finanzas.gastos"), "cajero sin permiso de gastos no ve Gastos");
  assert.ok(!cashierOffIds.includes("finanzas.cuentas"), "cajero sin permiso de cuentas no ve Cuentas");
  assert.ok(!cashierOffIds.includes("finanzas.reportes"), "cajero sin permiso de cierre no ve Reportes");

  const cashierRecIds = buildSearchIndex("cashier", false, { ...CASHIER_PERMISSIONS_OFF, receivables: true }).map((e) => e.id);
  assert.ok(cashierRecIds.includes("finanzas.cuentas"), "cajero con cuentas por cobrar sí la encuentra");
  assert.ok(!cashierRecIds.includes("finanzas.gastos"), "sigue sin ver Gastos");
});

test("en demo (sin sesión) se busca en todo el panel", () => {
  const ids = buildSearchIndex(null, true).map((e) => e.id);
  assert.ok(ids.includes("clientes"));
  assert.ok(ids.includes("equipo.roles"));
  assert.ok(ids.length >= buildSearchIndex("cashier").length);
});

test("cada tab de la barra inferior tiene entrada en el índice", () => {
  // El tabbar sale de visibleModules(role); la búsqueda debe cubrirlos todos.
  for (const role of ["admin", "superadmin", "cashier"]) {
    const tabs = bottomNavTabs(visibleModules(role));
    const ids = new Set(buildSearchIndex(role).map((e) => e.id));
    assert.ok(tabs.length >= 3, `${role} tiene tabbar`);
    for (const tab of tabs) {
      assert.ok(ids.has(tab.id), `${role}: ${tab.id} buscable`);
    }
  }
});

test("encuentra por etiqueta, acentos y palabra clave", () => {
  const entries = [
    entry("fact", "Facturación"),
    entry("crm", "Fichas", "clientes crm"),
    entry("roles", "Roles", "usuarios permisos"),
  ];

  assert.equal(searchEntries(entries, "facturacion")[0]?.id, "fact"); // acento
  assert.equal(searchEntries(entries, "CRM")[0]?.id, "crm"); // mayúsculas
  assert.equal(searchEntries(entries, "usuarios")[0]?.id, "roles"); // palabra clave
  assert.deepEqual(searchEntries(entries, "zzz"), []); // sin coincidencias
});

test("ordena: inicio de etiqueta, luego contiene, luego palabra clave", () => {
  const entries = [
    entry("a", "Fichas de clientes"),
    entry("b", "Clientes"),
    entry("c", "Administración", "clientes"),
  ];
  const ranked = searchEntries(entries, "clientes").map((e) => e.id);

  assert.deepEqual(ranked, ["b", "a", "c"]);
});

test("devuelve como máximo 8 resultados", () => {
  const entries = Array.from({ length: 12 }, (_, i) => entry(`e${i}`, `Clientes ${i}`));
  assert.equal(searchEntries(entries, "clientes").length, 8);
  // Consulta vacía: muestra los primeros del índice, tampoco más de 8.
  assert.equal(searchEntries(entries, "").length, 8);
});
