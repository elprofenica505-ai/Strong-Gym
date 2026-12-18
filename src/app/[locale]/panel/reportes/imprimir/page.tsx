import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FinanceUnavailable } from "@/components/admin/finance-unavailable";
import { PrintReportToolbar } from "@/components/admin/print-report-toolbar";
import { siteConfig } from "@/config/site";
import { isLocale } from "@/i18n/config";
import { isAdminRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { formatMoney } from "@/lib/finance/format-money";
import { readFinance } from "@/lib/finance/read-result";
import {
  MAX_PRINT_MOVEMENTS,
  MAX_PRINT_PENDING,
  buildExecutiveSummary,
  buildValidatedExportQuery,
  formatDisplayMonth,
} from "@/lib/reports/executive-print";
import { parseExportFilters } from "@/lib/reports/export-filter";
import { managuaDay, pendingPayments } from "@/lib/reports/finance-report";
import { loadFinanceReport } from "@/lib/reports/load";
import { DEMO_MODE } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reporte financiero ejecutivo",
  robots: { index: false, follow: false },
};

const issuedFmt = new Intl.DateTimeFormat("es-NI", {
  timeZone: "America/Managua",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const moveDateFmt = new Intl.DateTimeFormat("es-NI", {
  timeZone: "America/Managua",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function toSearchParams(raw: Record<string, string | string[] | undefined>): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue;
    sp.set(k, Array.isArray(v) ? (v[0] ?? "") : v);
  }
  return sp;
}

const pctText = (v: number) => `${v.toFixed(1)}%`;

export default async function PrintExecutiveReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ locale }, rawQuery] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();

  const backHref = `/${locale}/panel/reportes`;

  if (DEMO_MODE) {
    return (
      <div className="container-x py-10">
        <PrintReportToolbar backHref={backHref} />
        <p className="mx-auto max-w-[820px] rounded-2xl border border-line bg-cloud p-6 text-sm text-mist">
          Modo demostración: conectá Supabase para generar el reporte financiero imprimible. No se muestran cifras inventadas.
        </p>
      </div>
    );
  }

  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role) || user.mfa !== "ok") {
    redirect(`/${locale}/mi-cuenta`);
  }

  const sp = toSearchParams(rawQuery);
  const parsed = parseExportFilters(sp);
  if (!parsed.ok) {
    return (
      <div className="container-x py-10">
        <PrintReportToolbar backHref={backHref} />
        <div className="mx-auto max-w-[820px] rounded-2xl border border-alert/40 bg-alert/10 p-6 text-sm text-ink">
          <p className="font-semibold text-alert">No se pudo preparar el reporte</p>
          <p className="mt-1 text-mist">{parsed.message}</p>
          <Link href={backHref} className="mt-4 inline-block font-semibold text-brand-300 underline">
            Volver y corregir los filtros
          </Link>
        </div>
      </div>
    );
  }

  const includeMovements = sp.get("detalle") === "1";
  const supabase = await getSupabaseServerClient();
  const detail = supabase
    ? await readFinance(() => loadFinanceReport(supabase))
    : { ok: false as const, code: "FIN_REPORT_UNAVAILABLE", message: "No hay conexión con la base de datos." };

  if (!detail.ok) {
    return (
      <div className="container-x py-10">
        <PrintReportToolbar backHref={backHref} />
        <div className="mx-auto max-w-[820px]">
          <FinanceUnavailable locale={locale} code={detail.code} message={detail.message} />
        </div>
      </div>
    );
  }

  const now = new Date();
  const today = managuaDay(now);
  const pending = pendingPayments(detail.data.debtEntries);
  const report = buildExecutiveSummary(
    detail.data.rows,
    pending,
    detail.data.maps,
    parsed.filters,
    today,
    includeMovements,
  );
  const excelHref = `/api/admin/reportes/exportar?${buildValidatedExportQuery(parsed.filters)}`;
  const issuedBy = user.fullName?.trim() || "Administración";
  const isLoss = report.netNio < 0;

  return (
    <div className="container-x min-w-0 py-6 print:p-0">
      <PrintReportToolbar backHref={backHref} excelHref={excelHref} />

      {/* Hoja ejecutiva: usa <div> (nunca <header>/<footer>/<nav>/<aside>) por las reglas .strong-print-sheet */}
      <div className="strong-print-sheet mx-auto max-w-[820px] rounded-2xl border border-neutral-300 bg-white p-6 text-neutral-900 shadow-xl sm:p-10 print:max-w-none">
        {/* Encabezado de marca */}
        <div className="flex flex-col justify-between gap-4 border-b-2 border-[#d81a22] pb-4 sm:flex-row sm:items-start print:flex-row print:items-start">
          <div className="flex items-start gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- logotipo estático para impresión directa */}
            <img
              src="/brand/strong-gym-logo.jpg"
              alt={siteConfig.name}
              width={64}
              height={64}
              loading="eager"
              className="size-14 shrink-0 rounded-lg border border-neutral-200 bg-white object-contain"
            />
            <div>
              <p className="text-[10px] font-extrabold tracking-[0.2em] text-[#d81a22] uppercase">
                {siteConfig.name}
              </p>
              <h1 className="mt-0.5 text-[21px] leading-tight font-extrabold text-neutral-950">
                Reporte financiero ejecutivo
              </h1>
              <p className="mt-0.5 text-[11px] text-neutral-600">
                {siteConfig.address.city}, {siteConfig.address.region} · Tel. {siteConfig.phone}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-neutral-700 sm:min-w-[235px] sm:text-right print:min-w-[225px] print:text-right">
            <p className="text-[9px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Período consultado</p>
            <p className="text-[12.5px] font-bold text-neutral-950">{report.periodLabel}</p>
            <p className="mt-1 text-neutral-600">Emitido: {issuedFmt.format(now)}</p>
            <p className="text-neutral-600">Emitido por: {issuedBy}</p>
          </div>
        </div>

        {/* Alcance y filtros */}
        <div className="mt-3 rounded-md bg-neutral-100 px-3 py-2 text-[11px] text-neutral-700">
          {report.activeFilters.length === 0 ? (
            <span>
              <strong className="text-neutral-900">Alcance:</strong> todos los movimientos del período (solo los completados suman a ingresos y egresos). Moneda base: córdobas (C$).
            </span>
          ) : (
            <span>
              <strong className="text-neutral-900">Filtros aplicados:</strong>{" "}
              {report.activeFilters.map(([k, v], i) => (
                <span key={k}>
                  {i > 0 ? " · " : ""}
                  {k}: <strong className="text-neutral-900">{v}</strong>
                </span>
              ))}
              . Moneda base: córdobas (C$).
            </span>
          )}
        </div>

        {/* Tarjetas resumen */}
        <div className="print-avoid-break mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
          <div className="rounded-lg border border-neutral-300 bg-white p-3">
            <p className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">Ingresos</p>
            <p className="mt-1 font-mono text-[17px] leading-tight font-extrabold text-neutral-950">
              {formatMoney(report.incomeNio, "NIO")}
            </p>
            <p className="mt-1 text-[10.5px] text-neutral-600">
              {report.incomeCount} {report.incomeCount === 1 ? "movimiento" : "movimientos"}
            </p>
          </div>

          <div className="rounded-lg border border-neutral-300 bg-white p-3">
            <p className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">Egresos</p>
            <p className="mt-1 font-mono text-[17px] leading-tight font-extrabold text-neutral-950">
              {formatMoney(report.expenseNio, "NIO")}
            </p>
            <p className="mt-1 text-[10.5px] text-neutral-600">
              {report.expenseCount} {report.expenseCount === 1 ? "movimiento" : "movimientos"}
            </p>
          </div>

          <div className="rounded-lg border-2 border-neutral-900 bg-neutral-50 p-3">
            <p className="text-[10px] font-bold tracking-wider text-neutral-600 uppercase">
              Resultado neto · {isLoss ? "Pérdida" : "Ganancia"}
            </p>
            <p
              className={
                isLoss
                  ? "mt-1 font-mono text-[17px] leading-tight font-extrabold text-[#b91c1c]"
                  : "mt-1 font-mono text-[17px] leading-tight font-extrabold text-neutral-950"
              }
            >
              {formatMoney(report.netNio, "NIO")}
            </p>
            <p className="mt-1 text-[10.5px] text-neutral-600">
              {report.marginPct === null ? "Sin ingresos en el período" : `Margen neto: ${pctText(report.marginPct)}`}
            </p>
          </div>

          <div className="rounded-lg border border-neutral-300 bg-white p-3">
            <p className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">Por cobrar actual</p>
            <p className="mt-1 font-mono text-[17px] leading-tight font-extrabold text-neutral-950">
              {formatMoney(report.debtTotals.debtNio, "NIO")}
            </p>
            {report.debtTotals.debtUsd > 0 ? (
              <p className="font-mono text-[12px] font-bold text-neutral-800">
                + {formatMoney(report.debtTotals.debtUsd, "USD")}
              </p>
            ) : null}
            <p className="mt-1 text-[10.5px] text-neutral-600">
              {report.debtTotals.clientCount} {report.debtTotals.clientCount === 1 ? "cliente con saldo" : "clientes con saldo"}
            </p>
          </div>
        </div>

        {/* Notas informativas (no suman a ingresos/egresos) */}
        {report.commissionNio > 0 || report.transferCount > 0 || report.pendingCount > 0 || report.cancelledCount > 0 ? (
          <p className="mt-2.5 text-[10.5px] leading-relaxed text-neutral-600">
            <strong className="text-neutral-800">Informativo (no altera el resultado neto):</strong>{" "}
            {[
              report.commissionNio > 0 ? `Comisiones estimadas: ${formatMoney(report.commissionNio, "NIO")}` : null,
              report.transferCount > 0 ? `Transferencias entre cuentas: ${report.transferCount} (${formatMoney(report.transferNio, "NIO")})` : null,
              report.pendingCount > 0 ? `Pendientes: ${report.pendingCount} (${formatMoney(report.pendingNio, "NIO")})` : null,
              report.cancelledCount > 0 ? `Anulados: ${report.cancelledCount} (${formatMoney(report.cancelledNio, "NIO")})` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            .
          </p>
        ) : null}

        {report.completedCount === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-neutral-300 px-4 py-6 text-center text-[12px] text-neutral-600">
            No se encontraron movimientos completados en el período y filtros seleccionados.
          </div>
        ) : null}

        {/* Ingresos por origen y por método */}
        <div className="print-avoid-break mt-6 grid gap-5 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h2 className="border-b border-neutral-900 pb-1 text-[12px] font-extrabold tracking-wide text-neutral-950 uppercase">
              Ingresos por origen
            </h2>
            {report.incomeByKind.length === 0 ? (
              <p className="mt-2 text-[11px] text-neutral-500 italic">Sin ingresos completados en este período.</p>
            ) : (
              <table className="mt-2 w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-neutral-900 text-left text-white">
                    <th className="px-2 py-1.5 font-semibold">Origen</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Cant.</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Monto</th>
                    <th className="px-2 py-1.5 text-right font-semibold">%</th>
                  </tr>
                </thead>
                <tbody>
                  {report.incomeByKind.map((row, idx) => (
                    <tr key={row.label} className={idx % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-neutral-900">{row.label}</td>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-right font-mono text-neutral-700">{row.count}</td>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-right font-mono font-medium text-neutral-950">
                        {formatMoney(row.amountNio, "NIO")}
                      </td>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-right font-mono text-neutral-600">
                        {pctText(row.sharePct)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-neutral-100 font-bold">
                    <td className="px-2 py-1.5 text-neutral-950">Total ingresos</td>
                    <td className="px-2 py-1.5 text-right font-mono text-neutral-950">{report.incomeCount}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-neutral-950">
                      {formatMoney(report.incomeNio, "NIO")}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-neutral-950">100.0%</td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>

          <div>
            <h2 className="border-b border-neutral-900 pb-1 text-[12px] font-extrabold tracking-wide text-neutral-950 uppercase">
              Ingresos por método de pago
            </h2>
            {report.incomeByMethod.length === 0 ? (
              <p className="mt-2 text-[11px] text-neutral-500 italic">Sin ingresos completados en este período.</p>
            ) : (
              <table className="mt-2 w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-neutral-900 text-left text-white">
                    <th className="px-2 py-1.5 font-semibold">Método</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Cant.</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Monto</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Com. est.</th>
                  </tr>
                </thead>
                <tbody>
                  {report.incomeByMethod.map((row, idx) => (
                    <tr key={row.methodName} className={idx % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-neutral-900">{row.methodName}</td>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-right font-mono text-neutral-700">{row.count}</td>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-right font-mono font-medium text-neutral-950">
                        {formatMoney(row.amountNio, "NIO")}
                      </td>
                      <td className="border-b border-neutral-200 px-2 py-1.5 text-right font-mono text-neutral-600">
                        {row.commissionNio > 0 ? formatMoney(row.commissionNio, "NIO") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Desglose de egresos por categoría */}
        <div className="print-avoid-break mt-6">
          <h2 className="border-b border-neutral-900 pb-1 text-[12px] font-extrabold tracking-wide text-neutral-950 uppercase">
            Egresos por categoría
          </h2>
          {report.expenseByCategory.length === 0 ? (
            <p className="mt-2 text-[11px] text-neutral-500 italic">No hay egresos completados en este período.</p>
          ) : (
            <table className="mt-2 w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-neutral-900 text-left text-white">
                  <th className="px-2.5 py-1.5 font-semibold">Categoría</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Cantidad</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Monto (C$)</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">% del gasto</th>
                </tr>
              </thead>
              <tbody>
                {report.expenseByCategory.map((row, idx) => (
                  <tr key={row.label} className={idx % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-neutral-900">{row.label}</td>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono text-neutral-700">{row.count}</td>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono font-medium text-neutral-950">
                      {formatMoney(row.amountNio, "NIO")}
                    </td>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono text-neutral-600">
                      {pctText(row.sharePct)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-neutral-100 font-bold">
                  <td className="px-2.5 py-1.5 text-neutral-950">Total egresos</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-neutral-950">{report.expenseCount}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-neutral-950">
                    {formatMoney(report.expenseNio, "NIO")}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-neutral-950">100.0%</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Resumen mensual cuando el período abarca 2 o más meses */}
        {report.monthly.length > 1 ? (
          <div className="mt-6">
            <h2 className="border-b border-neutral-900 pb-1 text-[12px] font-extrabold tracking-wide text-neutral-950 uppercase">
              Resumen mensual del período ({report.monthly.length} meses con movimiento)
            </h2>
            <table className="mt-2 w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-neutral-900 text-left text-white">
                  <th className="px-2.5 py-1.5 font-semibold">Mes</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Mov.</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Ingresos</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Egresos</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Resultado neto</th>
                </tr>
              </thead>
              <tbody>
                {report.monthly.map((row, idx) => (
                  <tr key={row.month} className={idx % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 font-medium text-neutral-900">
                      {formatDisplayMonth(row.month)}
                    </td>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono text-neutral-700">
                      {row.count}
                    </td>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono text-neutral-900">
                      {formatMoney(row.incomeNio, "NIO")}
                    </td>
                    <td className="border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono text-neutral-900">
                      {formatMoney(row.expenseNio, "NIO")}
                    </td>
                    <td
                      className={
                        row.netNio < 0
                          ? "border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono font-semibold text-[#b91c1c]"
                          : "border-b border-neutral-200 px-2.5 py-1.5 text-right font-mono font-semibold text-neutral-950"
                      }
                    >
                      {formatMoney(row.netNio, "NIO")}
                    </td>
                  </tr>
                ))}
                <tr className="bg-neutral-100 font-bold">
                  <td className="px-2.5 py-1.5 text-neutral-950">Total del período</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-neutral-950">{report.completedCount}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-neutral-950">
                    {formatMoney(report.incomeNio, "NIO")}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-neutral-950">
                    {formatMoney(report.expenseNio, "NIO")}
                  </td>
                  <td
                    className={
                      isLoss
                        ? "px-2.5 py-1.5 text-right font-mono text-[#b91c1c]"
                        : "px-2.5 py-1.5 text-right font-mono text-neutral-950"
                    }
                  >
                    {formatMoney(report.netNio, "NIO")}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}

        {/* Cuentas por cobrar acumuladas */}
        {report.pendingList.length > 0 ? (
          <div className="print-avoid-break mt-6">
            <h2 className="border-b border-neutral-900 pb-1 text-[12px] font-extrabold tracking-wide text-neutral-950 uppercase">
              Pagos pendientes actuales ({report.pendingTotalCount})
            </h2>
            <p className="mt-1 text-[10px] text-neutral-600">
              Saldos acumulados al día de emisión (el rango de fechas no reduce deudas previas; no se mezclan monedas).
            </p>
            <table className="mt-2 w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-neutral-900 text-left text-white">
                  <th className="px-2.5 py-1.5 font-semibold">Cliente</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Saldo C$</th>
                  {report.debtTotals.debtUsd > 0 ? (
                    <th className="px-2.5 py-1.5 text-right font-semibold">Saldo US$</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {report.pendingList.map((p, idx) => (
                  <tr key={p.clientId} className={idx % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                    <td className="border-b border-neutral-200 px-2.5 py-1 text-neutral-900">{p.clientName}</td>
                    <td className="border-b border-neutral-200 px-2.5 py-1 text-right font-mono text-neutral-950">
                      {p.balance.debtNio > 0 ? formatMoney(p.balance.debtNio, "NIO") : "—"}
                    </td>
                    {report.debtTotals.debtUsd > 0 ? (
                      <td className="border-b border-neutral-200 px-2.5 py-1 text-right font-mono text-neutral-950">
                        {p.balance.debtUsd > 0 ? formatMoney(p.balance.debtUsd, "USD") : "—"}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
            {report.pendingTotalCount > MAX_PRINT_PENDING ? (
              <p className="mt-1.5 text-[10px] text-neutral-600">
                Mostrando los {MAX_PRINT_PENDING} clientes con mayor saldo de {report.pendingTotalCount}. El listado completo está en el Excel.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Detalle opcional de movimientos */}
        {includeMovements ? (
          <div className="mt-6">
            <h2 className="border-b border-neutral-900 pb-1 text-[12px] font-extrabold tracking-wide text-neutral-950 uppercase">
              Detalle de movimientos ({report.totalFilteredMovements})
            </h2>
            {report.movements.length === 0 ? (
              <p className="mt-2 text-[11px] text-neutral-500 italic">No hay movimientos para listar.</p>
            ) : (
              <table className="mt-2 w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-neutral-900 text-left text-white">
                    <th className="px-2 py-1.5 font-semibold">Fecha</th>
                    <th className="px-2 py-1.5 font-semibold">Tipo</th>
                    <th className="px-2 py-1.5 font-semibold">Concepto / Cliente</th>
                    <th className="px-2 py-1.5 font-semibold">Método / Cat.</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Monto C$</th>
                  </tr>
                </thead>
                <tbody>
                  {report.movements.map((m, idx) => {
                    const typeText = m.type === "income" ? "Ingreso" : m.type === "expense" ? "Egreso" : "Transferencia";
                    const statusSuffix = m.status === "pending" ? " (Pend.)" : m.status === "cancelled" ? " (Anul.)" : "";
                    return (
                      <tr key={m.id} className={idx % 2 === 1 ? "bg-neutral-50" : "bg-white"}>
                        <td className="border-b border-neutral-200 px-2 py-1 whitespace-nowrap font-mono text-neutral-700">
                          {moveDateFmt.format(new Date(m.occurredAt))}
                        </td>
                        <td className="border-b border-neutral-200 px-2 py-1 whitespace-nowrap text-neutral-800">
                          {typeText}
                          {statusSuffix}
                        </td>
                        <td className="border-b border-neutral-200 px-2 py-1 text-neutral-900">
                          <span className="font-medium">{m.concept}</span>
                          {m.clientName ? <span className="text-neutral-600"> · {m.clientName}</span> : null}
                        </td>
                        <td className="border-b border-neutral-200 px-2 py-1 text-neutral-700">
                          {m.type === "expense" ? m.categoryName || "Sin categoría" : m.methodName}
                        </td>
                        <td
                          className={
                            m.type === "expense"
                              ? "border-b border-neutral-200 px-2 py-1 text-right font-mono text-[#b91c1c]"
                              : "border-b border-neutral-200 px-2 py-1 text-right font-mono text-neutral-950"
                          }
                        >
                          {m.type === "expense" ? `-${formatMoney(m.amountNio, "NIO")}` : formatMoney(m.amountNio, "NIO")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {report.movementsTruncated ? (
              <p className="mt-1.5 text-[10px] font-medium text-[#b91c1c]">
                Mostrando los primeros {MAX_PRINT_MOVEMENTS} de {report.totalFilteredMovements} movimientos para cuidar el tamaño de impresión. Para el listado completo descargá el archivo Excel o CSV.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Observaciones y bloque de firmas */}
        <div className="print-avoid-break mt-8 border-t border-neutral-300 pt-4">
          <p className="text-[10px] font-bold tracking-wider text-neutral-600 uppercase">
            Observaciones / notas de archivo
          </p>
          <div className="mt-3 border-b border-neutral-300" />
          <div className="mt-6 border-b border-neutral-300" />

          <div className="mt-10 grid grid-cols-2 gap-10">
            <div className="text-center">
              <div className="border-t border-neutral-900 pt-1.5">
                <p className="text-[11px] font-bold text-neutral-950">Propietario / Dirección</p>
                <p className="text-[10px] text-neutral-600">Revisado y aprobado · Nombre, firma y fecha</p>
              </div>
            </div>
            <div className="text-center">
              <div className="border-t border-neutral-900 pt-1.5">
                <p className="text-[11px] font-bold text-neutral-950">Administración</p>
                <p className="text-[10px] text-neutral-600">Preparado / entregado · Nombre, firma y fecha</p>
              </div>
            </div>
          </div>

          <p className="mt-6 text-center text-[9.5px] leading-relaxed text-neutral-500">
            Documento interno de control administrativo · {siteConfig.name} · No es factura fiscal. Las cifras corresponden a los movimientos guardados en el sistema al momento de la emisión; pendientes, anulados y transferencias entre cuentas no modifican el resultado neto.
          </p>
        </div>
      </div>
    </div>
  );
}
