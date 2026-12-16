"use client";

import { siteConfig } from "@/config/site";
import {
  contingencyKindLabel,
  summarizeContingency,
  type ContingencyEntry,
} from "@/lib/contingency";
import { formatMoney } from "@/lib/finance/format-money";

export interface ReferencePlan {
  name: string;
  priceLabel: string;
}

interface PrintableSheetProps {
  mode: "blank" | "entries";
  entries: readonly ContingencyEntry[];
  plans?: readonly ReferencePlan[];
  locale: "es" | "en";
  /** Si es true, se muestra como vista previa en pantalla además de al imprimir. */
  preview?: boolean;
  /** Sólo UNA hoja en el documento debe llevar `.strong-print-sheet` al imprimir. */
  activeForPrint?: boolean;
}

const MIN_ROWS = 20;

export function PrintableContingencySheet({
  mode,
  entries,
  plans = [],
  locale,
  preview = false,
  activeForPrint = false,
}: PrintableSheetProps) {
  const isEn = locale === "en";
  const filled = mode === "entries" ? entries : [];
  const rowCount = Math.max(MIN_ROWS, filled.length);
  const summary = summarizeContingency(filled);

  const today = new Intl.DateTimeFormat(isEn ? "en-GB" : "es-NI", {
    timeZone: "America/Managua",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  const wrapperClass = [
    activeForPrint ? "strong-print-sheet" : "print:hidden",
    preview
      ? "block overflow-x-auto rounded-2xl border border-line bg-white p-5 text-black shadow-sm sm:p-8"
      : "hidden print:block bg-white text-black",
  ].join(" ");

  return (
    <div className={wrapperClass}>
      <div className="min-w-[640px] print:min-w-0">
        {/* Encabezado (div en vez de header para no chocarse con reglas de impresión) */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#d81a22] pb-3">
          <div>
            <p className="text-[10px] font-bold tracking-[0.18em] text-[#d81a22] uppercase">
              {siteConfig.name}
            </p>
            <h2 className="mt-0.5 text-[18px] leading-tight font-extrabold text-black">
              {isEn
                ? "Offline Contingency Sheet"
                : "Hoja de contingencia — registro sin sistema"}
            </h2>
            <p className="mt-0.5 text-[11px] text-neutral-700">
              {siteConfig.address.street}, {siteConfig.address.city} · Tel.{" "}
              {siteConfig.phone}
            </p>
          </div>
          <div className="shrink-0 text-right text-[11px] leading-snug text-neutral-800">
            <p className="font-bold">
              {mode === "entries"
                ? isEn
                  ? "Filled from notebook"
                  : "Con anotaciones locales"
                : isEn
                  ? "Blank sheet"
                  : "Plantilla en blanco"}
            </p>
            <p suppressHydrationWarning>
              {isEn ? "Printed:" : "Impresa:"} {today}
            </p>
            <p>
              {isEn ? "Currency:" : "Moneda:"} {siteConfig.currency.code} (
              {siteConfig.currency.symbol})
            </p>
          </div>
        </div>

        {/* Datos del corte */}
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 border border-neutral-400 p-2.5 text-[11px] sm:grid-cols-4">
          <div>
            <span className="font-bold">{isEn ? "Date:" : "Fecha:"}</span>{" "}
            <span className="inline-block min-w-[78px] border-b border-neutral-600">
              {mode === "entries" ? today : "\u00A0"}
            </span>
          </div>
          <div>
            <span className="font-bold">{isEn ? "Staff:" : "Recepción:"}</span>{" "}
            <span className="inline-block min-w-[88px] border-b border-neutral-600">
              &nbsp;
            </span>
          </div>
          <div>
            <span className="font-bold">{isEn ? "Outage:" : "Corte:"}</span>{" "}
            <span className="inline-block min-w-[78px] border-b border-neutral-600">
              &nbsp;
            </span>
          </div>
          <div>
            <span className="font-bold">{isEn ? "Reason:" : "Motivo:"}</span>{" "}
            {isEn
              ? "☐ Internet  ☐ Power"
              : "☐ Internet  ☐ Luz"}
          </div>
        </div>

        {/* Tarifas vigentes de referencia (solo si se cargaron de la base, NIO) */}
        {plans.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border border-neutral-300 bg-neutral-100 px-2.5 py-1.5 text-[10.5px] text-neutral-900">
            <span className="font-bold uppercase">
              {isEn ? "Active rates:" : "Tarifas de referencia:"}
            </span>
            {plans.map((plan) => (
              <span key={plan.name}>
                {plan.name}: <strong>{plan.priceLabel}</strong>
              </span>
            ))}
          </div>
        ) : null}

        {/* Tabla principal */}
        <table className="mt-3 w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-900 text-left text-[10px] tracking-wide text-white uppercase">
              <th className="w-7 border border-neutral-700 px-1.5 py-1.5 text-center">
                #
              </th>
              <th className="w-16 border border-neutral-700 px-2 py-1.5">
                {isEn ? "Time" : "Hora"}
              </th>
              <th className="border border-neutral-700 px-2 py-1.5">
                {isEn ? "Client name" : "Nombre del cliente"}
              </th>
              <th className="w-24 border border-neutral-700 px-2 py-1.5">
                {isEn ? "Type" : "Tipo"}
              </th>
              <th className="border border-neutral-700 px-2 py-1.5">
                {isEn ? "Detail / Note" : "Detalle (plan, producto, nota)"}
              </th>
              <th className="w-24 border border-neutral-700 px-2 py-1.5 text-right">
                {isEn ? "Paid (C$)" : "Pagó (C$)"}
              </th>
              <th className="w-14 border border-neutral-700 px-1.5 py-1.5 text-center">
                {isEn ? "Done" : "Pasado"}
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rowCount }, (_, idx) => {
              const row = filled[idx];
              const detailText = row
                ? [row.detail, row.note].filter(Boolean).join(" — ")
                : "";
              return (
                <tr key={row ? row.id : `blank-${idx}`} className="h-[26px]">
                  <td className="border border-neutral-400 px-1.5 py-1 text-center text-[10px] text-neutral-600">
                    {idx + 1}
                  </td>
                  <td className="border border-neutral-400 px-2 py-1 font-mono text-[10.5px]">
                    {row ? row.time : ""}
                  </td>
                  <td className="border border-neutral-400 px-2 py-1 font-medium">
                    {row ? row.clientName : ""}
                  </td>
                  <td className="border border-neutral-400 px-2 py-1 text-[10.5px]">
                    {row ? contingencyKindLabel(row.kind, locale) : ""}
                  </td>
                  <td className="border border-neutral-400 px-2 py-1 text-[10.5px] text-neutral-800">
                    {detailText}
                  </td>
                  <td className="border border-neutral-400 px-2 py-1 text-right font-mono text-[10.5px]">
                    {row ? formatMoney(row.amountNio, "NIO") : ""}
                  </td>
                  <td className="border border-neutral-400 px-1.5 py-1 text-center text-[13px] leading-none">
                    {row ? (row.reconciled ? "☑" : "☐") : "☐"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Totales y firmas */}
        <div className="mt-3 grid grid-cols-2 gap-4 text-[11px] sm:grid-cols-4">
          <div className="border border-neutral-400 p-2">
            <p className="text-[10px] font-bold text-neutral-700 uppercase">
              {isEn ? "Entries" : "Total clientes"}
            </p>
            <p className="mt-1 text-[13px] font-bold">
              {mode === "entries" ? summary.total : "\u00A0"}
            </p>
          </div>
          <div className="border border-neutral-400 p-2">
            <p className="text-[10px] font-bold text-neutral-700 uppercase">
              {isEn ? "Total cash (C$)" : "Total efectivo (C$)"}
            </p>
            <p className="mt-1 text-[13px] font-bold">
              {mode === "entries"
                ? formatMoney(summary.totalNio, "NIO")
                : "\u00A0"}
            </p>
          </div>
          <div className="border-b border-neutral-600 pt-6 pb-1 text-[10px] text-neutral-700">
            {isEn ? "Reception signature" : "Firma de recepción"}
          </div>
          <div className="border-b border-neutral-600 pt-6 pb-1 text-[10px] text-neutral-700">
            {isEn ? "Verified & entered by" : "Verificado al pasar a la app"}
          </div>
        </div>

        <p className="mt-2.5 text-[10px] text-neutral-700">
          {isEn
            ? "Note: Once internet is back, enter every row into the system (Clients / Cash / Sales) before closing the shift and tick ☑. Avoid writing sensitive data on this sheet."
            : "Instrucción: Al volver el internet, pasá cada fila al sistema (Clientes / Caja / Ventas) antes de cerrar el turno y marcá ☑. Anotá sólo nombre, concepto y monto (sin datos sensibles)."}
        </p>
      </div>
    </div>
  );
}
