import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { JSDOM } from "jsdom";
import { createLoader } from "./helpers/react-loader.mjs";
import { buildRows } from "../src/lib/reports/finance-report.ts";
import { parseExportFilters } from "../src/lib/reports/export-filter.ts";
import {
  DATE_RANGE_PRESETS,
  MAX_PRINT_MOVEMENTS,
  buildExecutiveSummary,
  buildValidatedExportQuery,
  computeDatePreset,
  formatPeriodLabel,
  matchingDatePreset,
} from "../src/lib/reports/executive-print.ts";

const maps = {
  methods: { m1: { name: "Efectivo", feePct: 0 }, m2: { name: "Tarjeta", feePct: 3 } },
  categories: { c1: "Electricidad", c2: "Limpieza" },
  accounts: { a1: "Caja NIO" },
  clients: { k1: "Socio Prueba 1", k2: "Socio Prueba 2" },
};

const base = {
  currency: "NIO",
  amountUsd: 0,
  fxUsed: null,
  categoryId: null,
  accountId: "a1",
  cashReceived: null,
  changeGiven: null,
  debtBefore: null,
  debtAfter: null,
  reference: null,
};

const sampleRows = buildRows(
  [
    { ...base, id: "t1", occurredAt: "2024-06-15T16:00:00Z", type: "income", status: "completed", amount: 650, amountNio: 650, methodId: "m1", clientId: "k1", concept: "Mensualidad", kind: "service_income" },
    { ...base, id: "t2", occurredAt: "2026-11-10T16:00:00Z", type: "income", status: "completed", amount: 1000, amountNio: 1000, methodId: "m2", clientId: "k2", concept: "Abono", kind: "debt_payment" },
    { ...base, id: "t3", occurredAt: "2026-12-02T16:00:00Z", type: "expense", status: "completed", amount: 400, amountNio: 400, methodId: null, categoryId: "c1", clientId: null, concept: "Recibo luz", kind: "expense" },
    { ...base, id: "t4", occurredAt: "2026-12-05T16:00:00Z", type: "expense", status: "completed", amount: 100, amountNio: 100, methodId: null, categoryId: "c2", clientId: null, concept: "Cloro", kind: "expense" },
    { ...base, id: "t5", occurredAt: "2026-12-10T16:00:00Z", type: "income", status: "pending", amount: 500, amountNio: 500, methodId: "m1", clientId: "k1", concept: "Pendiente", kind: "service_income" },
    { ...base, id: "t6", occurredAt: "2026-12-11T16:00:00Z", type: "income", status: "cancelled", amount: 300, amountNio: 300, methodId: "m1", clientId: "k1", concept: "Anulado", kind: "service_income" },
    { ...base, id: "t7", occurredAt: "2026-12-12T16:00:00Z", type: "transfer", status: "completed", amount: 250, amountNio: 250, methodId: null, clientId: null, concept: "Traspaso", kind: "legacy" },
  ],
  maps,
);

const samplePending = [
  {
    clientId: "k1",
    clientName: "Socio Prueba 1",
    balance: { debtNio: 200, debtUsd: 0, creditNio: 0, creditUsd: 0 },
    lastEntryAt: "2026-12-01T12:00:00Z",
    entries: [],
  },
  {
    clientId: "k2",
    clientName: "Socio Prueba 2",
    balance: { debtNio: 50, debtUsd: 10, creditNio: 0, creditUsd: 0 },
    lastEntryAt: "2026-12-02T12:00:00Z",
    entries: [],
  },
];

test("atajos de período cubren de hoy hasta 3 años y respetan fin de mes / bisiesto", () => {
  assert.equal(DATE_RANGE_PRESETS.length, 9);
  assert.deepEqual(computeDatePreset("today", "2026-12-18"), { from: "2026-12-18", to: "2026-12-18" });
  // 2026-12-18 es viernes -> lunes 2026-12-14
  assert.deepEqual(computeDatePreset("week", "2026-12-18"), { from: "2026-12-14", to: "2026-12-18" });
  // 2026-12-20 es domingo -> lunes 2026-12-14
  assert.deepEqual(computeDatePreset("week", "2026-12-20"), { from: "2026-12-14", to: "2026-12-20" });
  assert.deepEqual(computeDatePreset("month", "2026-12-18"), { from: "2026-12-01", to: "2026-12-18" });
  assert.deepEqual(computeDatePreset("3m", "2026-12-18"), { from: "2026-09-18", to: "2026-12-18" });
  assert.deepEqual(computeDatePreset("6m", "2026-12-18"), { from: "2026-06-18", to: "2026-12-18" });
  assert.deepEqual(computeDatePreset("1y", "2026-12-18"), { from: "2025-12-18", to: "2026-12-18" });
  assert.deepEqual(computeDatePreset("2y", "2026-12-18"), { from: "2024-12-18", to: "2026-12-18" });
  assert.deepEqual(computeDatePreset("3y", "2026-12-18"), { from: "2023-12-18", to: "2026-12-18" });
  assert.deepEqual(computeDatePreset("all", "2026-12-18"), { from: "", to: "" });

  // Ajuste de fin de mes sin desbordar a marzo
  assert.deepEqual(computeDatePreset("3m", "2026-05-31"), { from: "2026-02-28", to: "2026-05-31" });
  assert.deepEqual(computeDatePreset("3m", "2024-05-31"), { from: "2024-02-29", to: "2024-05-31" });
  assert.equal(matchingDatePreset("2023-12-18", "2026-12-18", "2026-12-18"), "3y");
  assert.equal(matchingDatePreset("2026-01-05", "2026-12-18", "2026-12-18"), null);
});

test("resumen ejecutivo excluye pendientes, anulados y transferencias del neto y conserva monedas de deuda separadas", () => {
  const parsed = parseExportFilters(new URLSearchParams({ from: "2023-12-18", to: "2026-12-18" }));
  assert.equal(parsed.ok, true);
  const s = buildExecutiveSummary(sampleRows, samplePending, maps, parsed.filters, "2026-12-18", false);
  assert.equal(s.incomeNio, 1650);
  assert.equal(s.expenseNio, 500);
  assert.equal(s.netNio, 1150);
  assert.equal(s.commissionNio, 30);
  assert.equal(s.transferCount, 1);
  assert.equal(s.pendingCount, 1);
  assert.equal(s.cancelledCount, 1);
  assert.equal(s.expenseByCategory[0].label, "Electricidad");
  assert.equal(s.expenseByCategory[0].sharePct, 80);
  assert.equal(s.monthly.length, 3);
  assert.deepEqual(
    s.monthly.map((m) => m.month),
    ["2024-06", "2026-11", "2026-12"],
  );
  // Deudas por cobrar: 200+50 NIO y 10 USD por separado, sin mezclar
  assert.equal(s.debtTotals.debtNio, 250);
  assert.equal(s.debtTotals.debtUsd, 10);
  assert.equal(s.debtTotals.clientCount, 2);
  // Sin detalle marcado, no lista movimientos
  assert.equal(s.movements.length, 0);
  assert.equal(s.movementsTruncated, false);
});

test("resumen ejecutivo acota el detalle impreso a MAX_PRINT_MOVEMENTS", () => {
  const many = Array.from({ length: MAX_PRINT_MOVEMENTS + 15 }, (_, i) => ({
    ...sampleRows[0],
    id: `m-${i}`,
  }));
  const parsed = parseExportFilters(new URLSearchParams({}));
  const s = buildExecutiveSummary(many, [], maps, parsed.filters, "2026-12-18", true);
  assert.equal(s.movements.length, MAX_PRINT_MOVEMENTS);
  assert.equal(s.totalFilteredMovements, MAX_PRINT_MOVEMENTS + 15);
  assert.equal(s.movementsTruncated, true);
  assert.equal(formatPeriodLabel(parsed.filters, "2026-12-18"), "Todo el historial al 18/12/2026");
  assert.equal(buildValidatedExportQuery(parsed.filters), "format=xlsx");
});

function loadPrintPage({ user = { id: "u1", role: "admin", mfa: "ok", fullName: "Dirección Prueba" }, demo = false, fail = false } = {}) {
  return createLoader({
    "server-only": "export {};",
    "@/lib/supabase/env": `export const isSupabaseConfigured=${!demo};export const DEMO_MODE=${demo};`,
    "@/lib/supabase/server": "export const getSupabaseServerClient=async()=>({});",
    "@/lib/data/queries": `export const getCurrentUser=async()=>(${JSON.stringify(user)});`,
    "@/lib/reports/load": fail
      ? "export async function loadFinanceReport(){throw new Error('boom');}"
      : `export async function loadFinanceReport(){return {generatedAt:'',rows:${JSON.stringify(sampleRows)},debtEntries:[],maps:${JSON.stringify(maps)}};}`,
    "next/navigation": "export function redirect(p){throw new Error('REDIRECT:'+p);}export function notFound(){throw new Error('NOT_FOUND');}",
    "next/link": `import React from ${JSON.stringify(import.meta.resolve("react"))};export default function Link({href,children,...p}){return React.createElement('a',{href:String(href),...p},children);}`,
  })("app/[locale]/panel/reportes/imprimir/page.tsx");
}

test("vista imprimible bloquea anónimo, cliente, entrenador, caja y admin sin MFA", async () => {
  for (const user of [
    null,
    { id: "u", role: "member", mfa: "not_required" },
    { id: "u", role: "trainer", mfa: "not_required" },
    { id: "u", role: "cashier", mfa: "ok" },
    { id: "u", role: "admin", mfa: "required" },
    { id: "u", role: "superadmin", mfa: "required" },
  ]) {
    const { default: Page } = await loadPrintPage({ user });
    await assert.rejects(
      Page({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({}) }),
      /REDIRECT:\/es\/mi-cuenta/,
    );
  }
});

test("vista imprimible renderiza hoja blanca ejecutiva con logo, categorías, meses y firmas para admin con MFA", async () => {
  const { default: Page } = await loadPrintPage();
  const html = renderToStaticMarkup(
    await Page({
      params: Promise.resolve({ locale: "es" }),
      searchParams: Promise.resolve({ from: "2023-12-18", to: "2026-12-18" }),
    }),
  );
  assert.match(html, /strong-print-sheet/);
  assert.match(html, /strong-gym-logo\.jpg/);
  assert.match(html, /Reporte financiero ejecutivo/);
  assert.match(html, /18\/12\/2023 al 18\/12\/2026/);
  assert.match(html, /Electricidad/);
  assert.match(html, /Junio 2024/);
  assert.match(html, /Propietario \/ Dirección/);
  assert.doesNotMatch(html, /Detalle de movimientos/);
  // No usar etiquetas <header>/<footer> dentro de .strong-print-sheet
  const sheetIdx = html.indexOf("strong-print-sheet");
  assert.doesNotMatch(html.slice(sheetIdx), /<(header|footer|nav|aside)\b/);
});

test("vista imprimible incluye detalle solo cuando detalle=1 y rechaza fechas inválidas", async () => {
  const { default: Page } = await loadPrintPage();
  const withDetail = renderToStaticMarkup(
    await Page({
      params: Promise.resolve({ locale: "es" }),
      searchParams: Promise.resolve({ from: "2026-12-01", to: "2026-12-18", detalle: "1" }),
    }),
  );
  assert.match(withDetail, /Detalle de movimientos/);
  assert.match(withDetail, /Recibo luz/);

  const invalid = renderToStaticMarkup(
    await Page({
      params: Promise.resolve({ locale: "es" }),
      searchParams: Promise.resolve({ from: "2026-12-20", to: "2026-12-01" }),
    }),
  );
  assert.match(invalid, /No se pudo preparar el reporte/);
  assert.doesNotMatch(invalid, /strong-print-sheet/);
});

test("vista imprimible muestra aviso en error de lectura y en modo demo (sin ceros falsos)", async () => {
  const { default: FailPage } = await loadPrintPage({ fail: true });
  const failHtml = renderToStaticMarkup(
    await FailPage({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({}) }),
  );
  assert.match(failHtml, /Información financiera no disponible/);
  assert.doesNotMatch(failHtml, /strong-print-sheet/);

  const { default: DemoPage } = await loadPrintPage({ demo: true });
  const demoHtml = renderToStaticMarkup(
    await DemoPage({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({}) }),
  );
  assert.match(demoHtml, /Modo demostración/);
  assert.doesNotMatch(demoHtml, /strong-print-sheet/);
});

test("ReportExportForm rellena fechas con atajos rápidos y enlaza botón Imprimir a /panel/reportes/imprimir", async () => {
  const { ReportExportForm } = await createLoader()("components/admin/report-export-form.tsx");
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>");
  const prev = { window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(dom.window.document.getElementById("root"));
  try {
    await act(async () => {
      root.render(React.createElement(ReportExportForm, { locale: "es", maps, today: "2026-12-18" }));
    });
    const doc = dom.window.document;
    const btn3y = [...doc.querySelectorAll("button")].find((b) => b.textContent === "3 años");
    assert.ok(btn3y);
    await act(async () => {
      btn3y.click();
    });
    assert.equal(doc.querySelector("input[name=from]").value, "2023-12-18");
    assert.equal(doc.querySelector("input[name=to]").value, "2026-12-18");
    assert.equal(btn3y.getAttribute("aria-pressed"), "true");

    const printBtn = [...doc.querySelectorAll("button[type=submit]")].find((b) => b.textContent.includes("Imprimir"));
    assert.ok(printBtn);
    assert.equal(printBtn.getAttribute("formaction"), "/es/panel/reportes/imprimir");
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();
    Object.assign(globalThis, prev);
  }
});
