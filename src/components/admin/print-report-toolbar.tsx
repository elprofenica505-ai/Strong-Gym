"use client";

import Link from "next/link";
import { ArrowLeft, FileSpreadsheet, Printer } from "lucide-react";

export function PrintReportToolbar({
  backHref,
  excelHref,
}: {
  backHref: string;
  excelHref?: string;
}) {
  return (
    <div className="mx-auto mb-6 flex max-w-[820px] flex-col gap-3 rounded-2xl border border-line bg-cloud p-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
      <div className="flex items-start gap-3">
        <Link
          href={backHref}
          className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-2 text-[0.8125rem] font-medium text-ink transition-colors hover:border-brand"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver a Reportes
        </Link>
        <p className="text-[0.8125rem] leading-snug text-fog">
          Elegí tu impresora o <strong className="text-ink">«Guardar como PDF»</strong>. Activá los gráficos de fondo si querés ver el encabezado oscuro y la línea roja.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        {excelHref ? (
          <a
            href={excelHref}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-2 text-[0.8125rem] font-medium text-ink transition-colors hover:border-fog"
          >
            <FileSpreadsheet className="size-4 text-mist" aria-hidden="true" />
            Excel
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[0.8125rem] font-semibold text-white transition-colors hover:bg-brand-600"
        >
          <Printer className="size-4" aria-hidden="true" />
          Imprimir / Guardar PDF
        </button>
      </div>
    </div>
  );
}
