/**
 * Reporte financiero ejecutivo imprimible (cálculo puro: sin base de datos ni red).
 * Reutiliza las mismas reglas de `finance-report.ts` y `export-filter.ts` para que
 * las cifras impresas coincidan exactamente con las del panel y el Excel.
 */
import {
  KIND_LABEL,
  cents,
  groupBy,
  managuaMonth,
  type DebtBalance,
  type LedgerKind,
  type LedgerRow,
  type NameMaps,
  type PendingClient,
} from "./finance-report.ts";
import {
  describeFilters,
  filterLedger,
  filterPending,
  type ExportFilters,
} from "./export-filter.ts";

export type DatePresetId = "today" | "week" | "month" | "3m" | "6m" | "1y" | "2y" | "3y" | "all";

export interface DatePreset {
  id: DatePresetId;
  label: string;
}

export const DATE_RANGE_PRESETS: readonly DatePreset[] = [
  { id: "today", label: "Hoy" },
  { id: "week", label: "Esta semana" },
  { id: "month", label: "Este mes" },
  { id: "3m", label: "3 meses" },
  { id: "6m", label: "6 meses" },
  { id: "1y", label: "1 año" },
  { id: "2y", label: "2 años" },
  { id: "3y", label: "3 años" },
  { id: "all", label: "Todo" },
];

/** Límite de filas de detalle al imprimir directo para evitar bloqueos en rangos de varios años. */
export const MAX_PRINT_MOVEMENTS = 500;
/** Límite de clientes en la tabla resumida de cuentas por cobrar impresas. */
export const MAX_PRINT_PENDING = 25;

const pad2 = (n: number) => String(n).padStart(2, "0");

function formatIsoUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function parseIsoDay(day: string): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y, m, d];
}

function shiftMonthsClamped(day: string, deltaMonths: number): string {
  const [y, m, d] = parseIsoDay(day);
  const targetFirst = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const ty = targetFirst.getUTCFullYear();
  const tm = targetFirst.getUTCMonth();
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return formatIsoUtc(new Date(Date.UTC(ty, tm, Math.min(d, lastDay))));
}

/** Calcula el rango inclusivo (AAAA-MM-DD) para un atajo rápido a partir del día actual en Managua. */
export function computeDatePreset(preset: DatePresetId, today: string): { from: string; to: string } {
  if (preset === "all") return { from: "", to: "" };
  if (preset === "today") return { from: today, to: today };
  const [y, m, d] = parseIsoDay(today);
  if (preset === "week") {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const isoDow = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay();
    dt.setUTCDate(dt.getUTCDate() - (isoDow - 1));
    return { from: formatIsoUtc(dt), to: today };
  }
  if (preset === "month") {
    return { from: `${y}-${pad2(m)}-01`, to: today };
  }
  const monthsBack: Record<Exclude<DatePresetId, "today" | "week" | "month" | "all">, number> = {
    "3m": -3,
    "6m": -6,
    "1y": -12,
    "2y": -24,
    "3y": -36,
  };
  return { from: shiftMonthsClamped(today, monthsBack[preset]), to: today };
}

export function matchingDatePreset(from: string, to: string, today: string): DatePresetId | null {
  for (const preset of DATE_RANGE_PRESETS) {
    const range = computeDatePreset(preset.id, today);
    if (range.from === from && range.to === to) return preset.id;
  }
  return null;
}

export function formatDisplayDay(day: string): string {
  const [y, m, d] = parseIsoDay(day);
  if (!y || !m || !d) return day;
  return `${pad2(d)}/${pad2(m)}/${y}`;
}

const MONTH_NAMES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function formatDisplayMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const name = MONTH_NAMES[(m ?? 1) - 1];
  return name && y ? `${name} ${y}` : ym;
}

export function formatPeriodLabel(filters: ExportFilters, today: string): string {
  if (!filters.from && !filters.to) return `Todo el historial al ${formatDisplayDay(today)}`;
  const start = filters.from ? formatDisplayDay(filters.from) : "Inicio";
  const end = formatDisplayDay(filters.to ?? today);
  return start === end ? start : `${start} al ${end}`;
}

export interface BreakdownRow {
  label: string;
  count: number;
  amountNio: number;
  sharePct: number;
}

export interface MethodBreakdownRow {
  methodName: string;
  feePct: number;
  count: number;
  amountNio: number;
  commissionNio: number;
}

export interface PeriodMonthRow {
  month: string;
  incomeNio: number;
  expenseNio: number;
  netNio: number;
  count: number;
}

export interface ExecutiveSummary {
  periodLabel: string;
  activeFilters: [string, string][];
  incomeNio: number;
  expenseNio: number;
  netNio: number;
  marginPct: number | null;
  commissionNio: number;
  completedCount: number;
  incomeCount: number;
  expenseCount: number;
  transferCount: number;
  transferNio: number;
  pendingCount: number;
  pendingNio: number;
  cancelledCount: number;
  cancelledNio: number;
  incomeByKind: BreakdownRow[];
  incomeByMethod: MethodBreakdownRow[];
  expenseByCategory: BreakdownRow[];
  monthly: PeriodMonthRow[];
  debtTotals: DebtBalance & { clientCount: number };
  pendingList: PendingClient[];
  pendingTotalCount: number;
  movements: LedgerRow[];
  totalFilteredMovements: number;
  movementsTruncated: boolean;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function sumNio(rows: LedgerRow[]): number {
  return cents(rows.reduce((acc, r) => acc + r.amountNio, 0));
}

/** Construye el resumen ejecutivo completo para la hoja imprimible. */
export function buildExecutiveSummary(
  rows: LedgerRow[],
  pending: PendingClient[],
  maps: NameMaps,
  filters: ExportFilters,
  today: string,
  includeMovements: boolean,
): ExecutiveSummary {
  const filtered = filterLedger(rows, filters);
  const filteredPending = filterPending(pending, filters);

  const done = filtered.filter((r) => r.status === "completed" && r.type !== "transfer");
  const incomes = done.filter((r) => r.type === "income");
  const expenses = done.filter((r) => r.type === "expense");
  const transfers = filtered.filter((r) => r.status === "completed" && r.type === "transfer");
  const pendingRows = filtered.filter((r) => r.status === "pending");
  const cancelledRows = filtered.filter((r) => r.status === "cancelled");

  const incomeNio = sumNio(incomes);
  const expenseNio = sumNio(expenses);
  const netNio = cents(incomeNio - expenseNio);
  const commissionNio = cents(incomes.reduce((acc, r) => acc + r.commissionNio, 0));
  const marginPct = incomeNio > 0 ? Math.round((netNio / incomeNio) * 1000) / 10 : null;

  const incomeByKind: BreakdownRow[] = groupBy(incomes, (r) => r.kind)
    .map(([kind, xs]) => {
      const amountNio = sumNio(xs);
      return {
        label: KIND_LABEL[kind as LedgerKind] ?? kind,
        count: xs.length,
        amountNio,
        sharePct: pct(amountNio, incomeNio),
      };
    })
    .sort((a, b) => b.amountNio - a.amountNio || a.label.localeCompare(b.label, "es"));

  const incomeByMethod: MethodBreakdownRow[] = groupBy(incomes, (r) => r.methodName || "Sin método")
    .map(([methodName, xs]) => ({
      methodName,
      feePct: xs[0]?.feePct ?? 0,
      count: xs.length,
      amountNio: sumNio(xs),
      commissionNio: cents(xs.reduce((acc, r) => acc + r.commissionNio, 0)),
    }))
    .sort((a, b) => b.amountNio - a.amountNio || a.methodName.localeCompare(b.methodName, "es"));

  const expenseByCategory: BreakdownRow[] = groupBy(expenses, (r) => r.categoryName || "Sin categoría")
    .map(([label, xs]) => {
      const amountNio = sumNio(xs);
      return {
        label,
        count: xs.length,
        amountNio,
        sharePct: pct(amountNio, expenseNio),
      };
    })
    .sort((a, b) => b.amountNio - a.amountNio || a.label.localeCompare(b.label, "es"));

  const monthly: PeriodMonthRow[] = groupBy(done, (r) => managuaMonth(r.occurredAt))
    .map(([month, xs]) => {
      const mInc = sumNio(xs.filter((r) => r.type === "income"));
      const mExp = sumNio(xs.filter((r) => r.type === "expense"));
      return {
        month,
        incomeNio: mInc,
        expenseNio: mExp,
        netNio: cents(mInc - mExp),
        count: xs.length,
      };
    })
    .sort((a, b) => a.month.localeCompare(b.month));

  const debtTotals = {
    debtNio: cents(filteredPending.reduce((acc, p) => acc + p.balance.debtNio, 0)),
    debtUsd: cents(filteredPending.reduce((acc, p) => acc + p.balance.debtUsd, 0)),
    creditNio: cents(filteredPending.reduce((acc, p) => acc + p.balance.creditNio, 0)),
    creditUsd: cents(filteredPending.reduce((acc, p) => acc + p.balance.creditUsd, 0)),
    clientCount: filteredPending.filter((p) => p.balance.debtNio > 0 || p.balance.debtUsd > 0).length,
  };

  const pendingWithDebt = filteredPending.filter((p) => p.balance.debtNio > 0 || p.balance.debtUsd > 0);
  const activeFilters = describeFilters(filters, maps).filter(([label, value]) => {
    if (label === "Desde (Managua)" || label === "Hasta (Managua)") return false;
    return value !== "Todos";
  });

  const sortedMovements = includeMovements
    ? [...filtered].sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0))
    : [];

  return {
    periodLabel: formatPeriodLabel(filters, today),
    activeFilters,
    incomeNio,
    expenseNio,
    netNio,
    marginPct,
    commissionNio,
    completedCount: done.length,
    incomeCount: incomes.length,
    expenseCount: expenses.length,
    transferCount: transfers.length,
    transferNio: sumNio(transfers),
    pendingCount: pendingRows.length,
    pendingNio: sumNio(pendingRows),
    cancelledCount: cancelledRows.length,
    cancelledNio: sumNio(cancelledRows),
    incomeByKind,
    incomeByMethod,
    expenseByCategory,
    monthly,
    debtTotals,
    pendingList: pendingWithDebt.slice(0, MAX_PRINT_PENDING),
    pendingTotalCount: pendingWithDebt.length,
    movements: sortedMovements.slice(0, MAX_PRINT_MOVEMENTS),
    totalFilteredMovements: filtered.length,
    movementsTruncated: includeMovements && filtered.length > MAX_PRINT_MOVEMENTS,
  };
}

/** Construye la query string segura para enlazar el Excel del mismo rango ya validado. */
export function buildValidatedExportQuery(filters: ExportFilters): string {
  const sp = new URLSearchParams();
  if (filters.from) sp.set("from", filters.from);
  if (filters.to) sp.set("to", filters.to);
  if (filters.kind !== "all") sp.set("kind", filters.kind);
  if (filters.status !== "all") sp.set("status", filters.status);
  if (filters.methodId) sp.set("method", filters.methodId);
  if (filters.categoryId) sp.set("category", filters.categoryId);
  if (filters.accountId) sp.set("account", filters.accountId);
  if (filters.clientId) sp.set("client", filters.clientId);
  sp.set("format", "xlsx");
  return sp.toString();
}
