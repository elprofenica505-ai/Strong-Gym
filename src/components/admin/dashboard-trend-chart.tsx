"use client";

import { useId, useState } from "react";
import type { KeyboardEvent } from "react";
import { CalendarRange, TrendingUp } from "lucide-react";
import { formatMoney } from "@/lib/finance/format-money";
import type {
  ActivityTrendPoint,
  FinanceTrendPoint,
  TrendPeriod,
  TrendPeriodId,
} from "@/lib/admin/dashboard-trends";
import { cn } from "@/lib/utils";

interface SeriesDefinition {
  id: string;
  label: string;
  color: string;
}

interface PlottablePoint {
  key: string;
  label: string;
  detail: string;
  values: Record<string, number>;
}

interface PlottablePeriod {
  id: TrendPeriodId;
  label: string;
  points: PlottablePoint[];
}

type DisplayFormat = "money" | "count";

function valueLabel(value: number, format: DisplayFormat) {
  return format === "money"
    ? formatMoney(value, "NIO", { compact: true })
    : new Intl.NumberFormat("es-NI", { maximumFractionDigits: 0 }).format(value);
}

function GroupedTrendChart({
  title,
  description,
  periods,
  series,
  format,
}: {
  title: string;
  description: string;
  periods: PlottablePeriod[];
  series: SeriesDefinition[];
  format: DisplayFormat;
}) {
  const uid = useId().replace(/:/g, "");
  const [periodId, setPeriodId] = useState<TrendPeriodId>(periods[0]?.id ?? "day");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const period = periods.find((item) => item.id === periodId) ?? periods[0];
  const points = period?.points ?? [];
  const activeIndex = selectedIndex !== null && selectedIndex < points.length ? selectedIndex : Math.max(0, points.length - 1);
  const activePoint = points[activeIndex];
  const maxValue = Math.max(1, ...points.flatMap((point) => series.map((item) => Math.max(0, point.values[item.id] ?? 0))));

  const width = 760;
  const height = 254;
  const left = 66;
  const right = 14;
  const top = 14;
  const bottom = 38;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const step = points.length > 0 ? plotWidth / points.length : plotWidth;
  const groupWidth = Math.min(step * 0.78, 48);
  const gap = Math.min(4, groupWidth * 0.08);
  const barWidth = Math.max(2, (groupWidth - gap * (series.length - 1)) / series.length);
  const labelStride = points.length > 12 ? 2 : 1;
  const yTicks = [0, 1 / 3, 2 / 3, 1];

  function focusPoint(index: number) {
    setSelectedIndex(index);
  }

  function onPointKeyDown(event: KeyboardEvent<SVGGElement>, index: number) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      focusPoint(index);
    }
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const nextIndex = Math.max(0, Math.min(index + delta, points.length - 1));
      event.currentTarget.closest("svg")?.querySelector<SVGGElement>(`[data-point-index="${nextIndex}"]`)?.focus();
    }
  }

  return (
    <section className="min-w-0 rounded-3xl border border-line bg-card p-4 sm:p-6" aria-label={title}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-brand-300">
            <TrendingUp className="size-4" aria-hidden="true" />
            <p className="text-[0.67rem] font-bold tracking-[0.15em] uppercase">Tendencia</p>
          </div>
          <h3 className="mt-1 font-display text-[1.35rem] tracking-wide text-ink">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-fog">{description}</p>
        </div>
        <div role="group" aria-label={`Periodo de ${title}`} className="grid grid-cols-3 rounded-xl border border-line bg-cloud p-1 sm:flex">
          {periods.map((item) => {
            const selected = item.id === period?.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                aria-controls={`${uid}-chart`}
                onClick={() => {
                  setPeriodId(item.id);
                  setSelectedIndex(null);
                }}
                className={cn(
                  "min-h-9 rounded-lg px-2.5 text-[0.68rem] font-semibold transition sm:px-3",
                  selected ? "bg-brand text-onbrand shadow-sm" : "text-mist hover:text-ink",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {series.map((item) => (
          <span key={item.id} className="inline-flex items-center gap-1.5 text-[0.68rem] text-mist">
            <i className="size-2.5 rounded-[3px]" style={{ backgroundColor: item.color }} aria-hidden="true" />
            {item.label}
          </span>
        ))}
        <span className="ml-auto inline-flex items-center gap-1.5 text-[0.66rem] text-fog"><CalendarRange className="size-3.5" aria-hidden="true" />{points.length} periodos</span>
      </div>

      {points.length ? (
        <>
          <div className="mt-2 overflow-hidden rounded-2xl bg-gradient-to-b from-white/[0.025] to-transparent px-1 pt-2">
            <svg
              id={`${uid}-chart`}
              viewBox={`0 0 ${width} ${height}`}
              className="block h-auto w-full overflow-visible"
              role="group"
              aria-label={`${title}, periodo ${period?.label}`}
              preserveAspectRatio="xMidYMid meet"
            >
              {yTicks.map((ratio) => {
                const y = top + (1 - ratio) * plotHeight;
                const tickValue = maxValue * ratio;
                return (
                  <g key={ratio} aria-hidden="true">
                    <line x1={left} x2={width - right} y1={y} y2={y} stroke="#2b2b31" strokeWidth="1" strokeDasharray={ratio === 0 ? undefined : "3 5"} />
                    <text x={left - 9} y={y + 4} fill="#8e8e99" fontSize="10" textAnchor="end">{valueLabel(tickValue, format)}</text>
                  </g>
                );
              })}
              {points.map((point, index) => {
                const center = left + step * (index + 0.5);
                const startX = center - (barWidth * series.length + gap * (series.length - 1)) / 2;
                const isSelected = index === activeIndex;
                const showLabel = index % labelStride === 0 || index === points.length - 1;
                return (
                  <g
                    key={point.key}
                    data-point-index={index}
                    role="button"
                    tabIndex={0}
                    aria-label={`${point.detail}: ${series.map((item) => `${item.label} ${valueLabel(point.values[item.id] ?? 0, format)}`).join(", ")}`}
                    onClick={() => focusPoint(index)}
                    onFocus={() => focusPoint(index)}
                    onKeyDown={(event) => onPointKeyDown(event, index)}
                    className="cursor-pointer outline-none"
                  >
                    {isSelected ? <rect x={left + step * index + 1} y={top} width={Math.max(step - 2, 1)} height={plotHeight} rx="8" fill="#ffffff" opacity="0.035" /> : null}
                    <rect x={left + step * index} y={top} width={step} height={plotHeight} fill="transparent" />
                    {series.map((item, seriesIndex) => {
                      const value = Math.max(0, point.values[item.id] ?? 0);
                      const barHeight = (value / maxValue) * plotHeight;
                      const x = startX + seriesIndex * (barWidth + gap);
                      return (
                        <g key={item.id}>
                          <rect
                            x={x}
                            y={top + plotHeight - Math.max(barHeight, value > 0 ? 2 : 0)}
                            width={barWidth}
                            height={Math.max(barHeight, value > 0 ? 2 : 0)}
                            rx={Math.min(4, barWidth / 2)}
                            fill={item.color}
                            opacity={isSelected ? 1 : 0.76}
                          >
                            <title>{`${point.detail} · ${item.label}: ${valueLabel(value, format)}`}</title>
                          </rect>
                        </g>
                      );
                    })}
                    {showLabel ? (
                      <text x={center} y={height - 12} fill={isSelected ? "#ffffff" : "#8e8e99"} fontSize="10" fontWeight={isSelected ? "700" : "500"} textAnchor="middle">{point.label}</text>
                    ) : null}
                    {isSelected ? <rect x={left + step * index + 1} y={top} width={Math.max(step - 2, 1)} height={plotHeight} rx="8" fill="none" stroke="#ffffff" strokeOpacity="0.14" /> : null}
                  </g>
                );
              })}
            </svg>
          </div>

          {activePoint ? (
            <div className="mt-3 rounded-2xl border border-line bg-cloud px-3.5 py-3 sm:px-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-ink">{activePoint.detail}</p>
                <p className="text-[0.65rem] text-fog">Toca una barra para ver el detalle</p>
              </div>
              <div className={cn("grid gap-2", series.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
                {series.map((item) => (
                  <div key={item.id} className="min-w-0">
                    <p className="truncate text-[0.64rem] text-fog">{item.label}</p>
                    <p className="mt-0.5 truncate text-sm font-bold text-ink tabular-nums">{valueLabel(activePoint.values[item.id] ?? 0, format)}</p>
                  </div>
                ))}
                {format === "money" ? (
                  <div className="col-span-2 border-l border-line pl-3 sm:col-span-1">
                    <p className="text-[0.64rem] text-fog">Resultado</p>
                    <p className={cn("mt-0.5 text-sm font-bold tabular-nums", (activePoint.values.income ?? 0) - (activePoint.values.expense ?? 0) >= 0 ? "text-ok" : "text-alert")}>
                      {formatMoney((activePoint.values.income ?? 0) - (activePoint.values.expense ?? 0), "NIO", { compact: true })}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-5 rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-fog">No hay datos de este periodo para dibujar el gráfico.</p>
      )}
    </section>
  );
}

export function FinanceTrendChart({ periods }: { periods: TrendPeriod<FinanceTrendPoint>[] }) {
  const plotPeriods: PlottablePeriod[] = periods.map((period) => ({
    ...period,
    points: period.points.map((point) => ({
      key: point.key,
      label: point.label,
      detail: point.detail,
      values: { income: point.income, expense: point.expense },
    })),
  }));
  return (
    <GroupedTrendChart
      title="Ingresos, egresos y resultado"
      description="Compara cada día, semana o mes usando la misma escala. El resultado es lo registrado, no utilidad contable completa."
      periods={plotPeriods}
      series={[
        { id: "income", label: "Ingresos", color: "#d81a22" },
        { id: "expense", label: "Egresos", color: "#fb923c" },
      ]}
      format="money"
    />
  );
}

export function ActivityTrendChart({ periods }: { periods: TrendPeriod<ActivityTrendPoint>[] }) {
  const plotPeriods: PlottablePeriod[] = periods.map((period) => ({
    ...period,
    points: period.points.map((point) => ({
      key: point.key,
      label: point.label,
      detail: point.detail,
      values: {
        reservations: point.reservations,
        attended: point.attended,
        messages: point.messages,
      },
    })),
  }));
  return (
    <GroupedTrendChart
      title="Movimiento del gimnasio"
      description="Reservas y asistencias de clases, junto con consultas que llegaron desde el sitio."
      periods={plotPeriods}
      series={[
        { id: "reservations", label: "Reservas", color: "#a78bfa" },
        { id: "attended", label: "Asistencias", color: "#34d399" },
        { id: "messages", label: "Mensajes web", color: "#60a5fa" },
      ]}
      format="count"
    />
  );
}
