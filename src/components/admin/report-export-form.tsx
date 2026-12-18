"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import type { NameMaps } from "@/lib/reports/finance-report";
import {
  DATE_RANGE_PRESETS,
  computeDatePreset,
  matchingDatePreset,
} from "@/lib/reports/executive-print";

const ENDPOINT = "/api/admin/reportes/exportar";

const field =
  "mt-1.5 w-full rounded-xl border border-line bg-card px-3 py-2.5 text-[0.875rem] text-ink focus:border-brand focus:outline-none";
const label = "block text-[0.8125rem] font-medium text-mist";

function byName(entries: Record<string, string>): [string, string][] {
  return Object.entries(entries).sort((a, b) => a[1].localeCompare(b[1], "es"));
}

/**
 * Exportación e impresión con filtros. Sigue siendo un formulario GET estándar:
 * los atajos rápidos rellenan Desde/Hasta, y el botón «Imprimir / Guardar PDF»
 * envía los mismos filtros a la vista ejecutiva limpia lista para imprimir.
 */
export function ReportExportForm({
  locale = "es",
  maps,
  today,
}: {
  locale?: string;
  maps: NameMaps;
  today: string;
}) {
  const safeLocale = locale === "en" ? "en" : "es";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const activePreset = matchingDatePreset(from, to, today);

  const methods = Object.entries(maps.methods)
    .map(([id, m]) => [id, m.name] as [string, string])
    .sort((a, b) => a[1].localeCompare(b[1], "es"));

  return (
    <form method="get" action={ENDPOINT} className="rounded-2xl border border-line bg-cloud p-5 sm:p-7">
      <div className="mb-5">
        <p className="text-[0.8125rem] font-medium text-mist">Período rápido</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Atajos de período">
          {DATE_RANGE_PRESETS.map((preset) => {
            const active = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  const range = computeDatePreset(preset.id, today);
                  setFrom(range.from);
                  setTo(range.to);
                }}
                className={
                  active
                    ? "rounded-full border border-brand bg-brand px-3.5 py-1.5 text-[0.78rem] font-semibold text-white transition-colors"
                    : "rounded-full border border-line bg-card px-3.5 py-1.5 text-[0.78rem] font-medium text-ink transition-colors hover:border-brand/60"
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className={label}>
          Desde
          <input
            type="date"
            name="from"
            max={today}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={field}
          />
        </label>
        <label className={label}>
          Hasta
          <input
            type="date"
            name="to"
            max={today}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={field}
          />
        </label>
        <label className={label}>
          Tipo
          <select name="kind" defaultValue="all" className={field}>
            <option value="all">Todos</option>
            <option value="income">Ingresos</option>
            <option value="expense">Egresos</option>
          </select>
        </label>
        <label className={label}>
          Estado
          <select name="status" defaultValue="all" className={field}>
            <option value="all">Todos</option>
            <option value="completed">Completados</option>
            <option value="pending">Pendientes</option>
            <option value="cancelled">Anulados</option>
          </select>
        </label>
        <label className={label}>
          Método de pago
          <select name="method" defaultValue="" className={field}>
            <option value="">Todos</option>
            {methods.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Categoría
          <select name="category" defaultValue="" className={field}>
            <option value="">Todas</option>
            {byName(maps.categories).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Cuenta
          <select name="account" defaultValue="" className={field}>
            <option value="">Todas</option>
            {byName(maps.accounts).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Cliente
          <select name="client" defaultValue="" className={field}>
            <option value="">Todos</option>
            {byName(maps.clients).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="mt-5 flex items-start gap-2.5 text-[0.8125rem] text-mist">
        <input
          type="checkbox"
          name="detalle"
          value="1"
          className="mt-0.5 size-4 accent-[#d81a22]"
        />
        <span>
          Incluir listado detallado de movimientos al imprimir / guardar PDF{" "}
          <span className="text-fog">(recomendado para 1 día o 1 semana; para varios meses o años conviene solo el resumen)</span>.
        </span>
      </label>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-[0.8125rem] text-fog">
          Se exporta o imprime todo lo que cumple los filtros, no sólo lo que ves en pantalla. Los montos salen en córdobas con el equivalente guardado en cada movimiento. Las fechas usan el día de Managua.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            formAction={`/${safeLocale}/panel/reportes/imprimir`}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-brand bg-card px-4 py-2 text-[0.8125rem] font-semibold text-ink transition-colors hover:bg-brand/10"
          >
            <Printer className="size-4 text-brand" aria-hidden="true" />
            Imprimir / Guardar PDF
          </button>
          <button
            type="submit"
            name="format"
            value="xlsx"
            className="inline-flex items-center justify-center rounded-full bg-brand px-4 py-2 text-[0.8125rem] font-semibold text-white hover:bg-brand-600"
          >
            Descargar Excel
          </button>
          <button
            type="submit"
            name="format"
            value="csv"
            className="inline-flex items-center justify-center rounded-full border border-line px-4 py-2 text-[0.8125rem] text-ink hover:border-fog"
          >
            Descargar CSV
          </button>
        </div>
      </div>
    </form>
  );
}
