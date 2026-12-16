"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CrmOptions, PlanAccess, PlanValidity, Visit } from "@/lib/crm/types";
import { accessLabel, formatPlanDate } from "@/lib/crm/validity";
import {
  CALENDAR_WEEKDAYS,
  buildMonthCells,
  classifyValidityDay,
  computePlanWindow,
  countVisitsInMonth,
  countVisitsInRange,
  describeStartOffset,
  describeStartPhrase,
  diffIsoDays,
  formatFullDay,
  formatMonthHeading,
  formatMonthShort,
  formatShortDay,
  formatVisitTime,
  indexVisitsByDay,
  inferGymTier,
  isoMonthKey,
  resolveGymValidity,
  resolveNextClassStartOn,
  shiftMonthKey,
  tierShortLabel,
  type GymValiditySnapshot,
  type PlanWindow,
  type ValidityDayState,
} from "@/lib/crm/validity-calendar";
import { formatMoney } from "@/lib/finance/format-money";

export interface ValidityTariff {
  plan: CrmOptions["plans"][number];
  amount: number;
  currency: "NIO" | "USD";
  buttonLabel: string;
  isDayPass: boolean;
  isClass: boolean;
}

interface ClientValidityHubProps {
  mode: "checkout" | "overview";
  clientStatus: "active" | "frozen" | "cancelled";
  validity: PlanValidity | null | undefined;
  visits: Visit[];
  plans: CrmOptions["plans"];
  gymTariffs: ValidityTariff[];
  classTariffs: ValidityTariff[];
  selectedPlanId: string | null;
  disabled: boolean;
  onSelectTariff: (tariff: ValidityTariff) => void;
  onOpenCalendars?: () => void;
}

const VALIDITY_CELL_STYLES: Record<ValidityDayState, string> = {
  today_active:
    "border-white bg-brand font-bold text-white ring-2 ring-white/85 shadow-[0_0_16px_rgba(255,42,52,0.85)]",
  elapsed: "border-brand/70 bg-brand/35 font-semibold text-white",
  remaining: "border-emerald-400/55 bg-emerald-500/20 font-medium text-emerald-100",
  upcoming: "border-sky-400/55 bg-sky-500/20 font-medium text-sky-100",
  preview:
    "border-dashed border-white/85 bg-sky-400/20 font-semibold text-white shadow-[0_0_12px_-4px_rgba(255,255,255,0.45)]",
  expired: "border-alert/35 bg-alert/10 text-alert/90",
  today: "border-white/75 bg-white/10 font-bold text-white",
  none: "border-line/40 bg-paper/45 text-fog",
};

const VALIDITY_STATE_LABEL: Record<ValidityDayState, string> = {
  today_active: "Hoy, vigencia activa",
  elapsed: "Día recorrido de la vigencia",
  remaining: "Día vigente restante",
  upcoming: "Día de próxima vigencia programada",
  preview: "Vista previa del plan seleccionado",
  expired: "Última vigencia vencida",
  today: "Hoy",
  none: "Sin vigencia",
};

function dayWord(n: number): string {
  return n === 1 ? "día" : "días";
}

function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function activeClassProgress(
  access: PlanAccess | undefined,
  today: string,
): { elapsed: number; remaining: number; total: number } | null {
  if (
    !access ||
    access.state !== "active" ||
    !access.starts_on ||
    !access.expires_on
  ) {
    return null;
  }
  const total = Math.max(1, diffIsoDays(access.starts_on, access.expires_on) + 1);
  if (total <= 1) return null;
  const elapsed = Math.max(0, Math.min(total, diffIsoDays(access.starts_on, today)));
  const remaining = Math.max(0, diffIsoDays(today, access.expires_on) + 1);
  return { elapsed, remaining, total };
}

function ProgressStrip({
  elapsed,
  total,
  label,
}: {
  elapsed: number;
  total: number;
  label: string;
}) {
  const safeTotal = Math.max(1, total);
  const pctElapsed = Math.max(0, Math.min(100, (elapsed / safeTotal) * 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeTotal}
      aria-valuenow={elapsed}
      className="flex h-2.5 w-full overflow-hidden rounded-full border border-white/10 bg-paper"
    >
      {pctElapsed > 0 && (
        <span
          className="h-full bg-brand shadow-[0_0_12px_rgba(255,42,52,0.75)] transition-all duration-300"
          style={{ width: `${pctElapsed}%` }}
        />
      )}
      {pctElapsed < 100 && (
        <span
          className="h-full bg-emerald-400/70 transition-all duration-300"
          style={{ width: `${100 - pctElapsed}%` }}
        />
      )}
    </div>
  );
}

function ValidityCalendar({
  snapshot,
  preview,
  previewName,
  month,
  onChangeMonth,
}: {
  snapshot: GymValiditySnapshot;
  preview: PlanWindow | null;
  previewName: string | null;
  month: string;
  onChangeMonth: (next: string) => void;
}) {
  const todayMonth = isoMonthKey(snapshot.today);
  const cells = useMemo(() => buildMonthCells(month), [month]);

  const spanEnd =
    preview?.expiresOn ??
    snapshot.upcoming[snapshot.upcoming.length - 1]?.expiresOn ??
    snapshot.active?.expiresOn ??
    null;
  const spanEndMonth = spanEnd ? isoMonthKey(spanEnd) : null;
  const continuesAfter = !!spanEndMonth && spanEndMonth > month;

  const hasExpiredInView =
    !snapshot.active &&
    !!snapshot.lastExpired &&
    cells.some(
      (c) =>
        c.inMonth &&
        c.iso >= snapshot.lastExpired!.startedOn &&
        c.iso <= snapshot.lastExpired!.expiresOn,
    );

  const subtitle = preview
    ? `Vista previa: ${previewName ?? "plan"} (${formatShortDay(preview.startsOn)} – ${formatShortDay(preview.expiresOn)})`
    : snapshot.active
      ? snapshot.isDayPassActive
        ? `Pase del día vigente hoy (${formatShortDay(snapshot.today)})`
        : `${snapshot.active.elapsedDays} ${snapshot.active.elapsedDays === 1 ? "recorrido" : "recorridos"} · ${snapshot.active.remainingDays} ${snapshot.active.remainingDays === 1 ? "restante" : "restantes"}`
      : snapshot.upcoming.length > 0
        ? `Inicia el ${formatShortDay(snapshot.upcoming[0].startedOn)}`
        : snapshot.lastExpired
          ? `Venció el ${formatShortDay(snapshot.lastExpired.expiresOn)}`
          : "Sin vigencia activa";

  return (
    <div
      className="flex flex-col rounded-2xl border border-line bg-paper/75 p-4"
      aria-label="Calendario de recorrido de vigencia"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
            <CalendarRange className="size-4 shrink-0 text-brand-300" aria-hidden="true" />
            Recorrido de vigencia
          </h4>
          <p className="mt-0.5 text-xs text-fog">{subtitle}</p>
        </div>
        {month !== todayMonth && (
          <button
            type="button"
            onClick={() => onChangeMonth(todayMonth)}
            className="shrink-0 rounded-full border border-line bg-card px-2.5 py-1 text-[0.7rem] font-semibold text-mist transition hover:border-brand hover:text-ink"
          >
            Hoy
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChangeMonth(shiftMonthKey(month, -1))}
          aria-label="Mes anterior del calendario de vigencia"
          className="grid size-8 place-items-center rounded-lg border border-line bg-card text-mist transition hover:border-brand hover:text-ink"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <span className="text-sm font-semibold text-ink">
          {formatMonthHeading(month)}
        </span>
        <button
          type="button"
          onClick={() => onChangeMonth(shiftMonthKey(month, 1))}
          aria-label="Mes siguiente del calendario de vigencia"
          className="grid size-8 place-items-center rounded-lg border border-line bg-card text-mist transition hover:border-brand hover:text-ink"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[0.68rem] font-semibold uppercase tracking-wider text-fog">
        {CALENDAR_WEEKDAYS.map((wd) => (
          <span key={wd} className="py-1">
            {wd}
          </span>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          const state = classifyValidityDay(cell.iso, snapshot, preview);
          const fullLabel = `${formatFullDay(cell.iso)}: ${VALIDITY_STATE_LABEL[state]}`;
          return (
            <div
              key={cell.iso}
              data-day={cell.iso}
              data-validity-state={cell.inMonth ? state : "outside"}
              title={fullLabel}
              aria-label={cell.inMonth ? fullLabel : undefined}
              aria-hidden={cell.inMonth ? undefined : true}
              className={`grid h-9 place-items-center rounded-lg border text-xs tabular-nums transition ${
                cell.inMonth
                  ? VALIDITY_CELL_STYLES[state]
                  : "border-transparent bg-transparent text-fog/25"
              }`}
            >
              {cell.dayNumber}
            </div>
          );
        })}
      </div>

      {continuesAfter && spanEndMonth && (
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-fog">
          <span>Sigue hasta {formatShortDay(spanEnd!)}</span>
          <button
            type="button"
            onClick={() => onChangeMonth(spanEndMonth)}
            className="font-semibold text-brand-300 underline-offset-2 hover:underline"
          >
            Ver {formatMonthShort(spanEndMonth)} →
          </button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-line/60 pt-2.5 text-[0.7rem] text-mist">
        {(snapshot.active || !preview) && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border border-brand/80 bg-brand/45" />
              Recorridos{snapshot.active ? ` (${snapshot.active.elapsedDays})` : ""}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border border-white bg-brand ring-1 ring-white/80" />
              Hoy
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border border-emerald-400/70 bg-emerald-500/30" />
              Restantes{snapshot.active ? ` (${snapshot.active.remainingDays})` : ""}
            </span>
          </>
        )}
        {snapshot.upcoming.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-sky-400/70 bg-sky-500/30" />
            Programado
          </span>
        )}
        {preview && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-dashed border-white bg-sky-400/25" />
            Por cobrar ({preview.days} {dayWord(preview.days)})
          </span>
        )}
        {hasExpiredInView && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-alert/60 bg-alert/15" />
            Vencida
          </span>
        )}
      </div>
    </div>
  );
}

function AttendanceCalendar({
  snapshot,
  visits,
  visitsByDay,
  month,
  onChangeMonth,
}: {
  snapshot: GymValiditySnapshot;
  visits: Visit[];
  visitsByDay: Map<string, Visit[]>;
  month: string;
  onChangeMonth: (next: string) => void;
}) {
  const todayMonth = isoMonthKey(snapshot.today);
  const cells = useMemo(() => buildMonthCells(month), [month]);
  const [inspectedDay, setInspectedDay] = useState<string | null>(null);

  const monthCount = useMemo(
    () => countVisitsInMonth(visitsByDay, month),
    [visitsByDay, month],
  );

  const activeRange = snapshot.active
    ? { start: snapshot.active.startedOn, end: snapshot.today }
    : null;

  const latestVisitDay = useMemo(() => {
    let best: string | null = null;
    for (const day of visitsByDay.keys()) {
      if (!best || day > best) best = day;
    }
    return best;
  }, [visitsByDay]);

  const activeDetailDay =
    inspectedDay && visitsByDay.has(inspectedDay) ? inspectedDay : latestVisitDay;
  const activeDayVisits = activeDetailDay ? visitsByDay.get(activeDetailDay) ?? [] : [];
  const primaryVisit = activeDayVisits[0];

  return (
    <div
      className="flex flex-col rounded-2xl border border-line bg-paper/75 p-4"
      aria-label="Calendario de asistencia al gimnasio"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
            <CalendarCheck2 className="size-4 shrink-0 text-emerald-300" aria-hidden="true" />
            Asistencia al gimnasio
          </h4>
          <p className="mt-0.5 text-xs text-fog">
            {monthCount === 0
              ? "Sin entradas en este mes"
              : `${monthCount} ${monthCount === 1 ? "día asistido" : "días asistidos"} en este mes`}
          </p>
        </div>
        {month !== todayMonth && (
          <button
            type="button"
            onClick={() => onChangeMonth(todayMonth)}
            className="shrink-0 rounded-full border border-line bg-card px-2.5 py-1 text-[0.7rem] font-semibold text-mist transition hover:border-brand hover:text-ink"
          >
            Hoy
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChangeMonth(shiftMonthKey(month, -1))}
          aria-label="Mes anterior del calendario de asistencia"
          className="grid size-8 place-items-center rounded-lg border border-line bg-card text-mist transition hover:border-brand hover:text-ink"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <span className="text-sm font-semibold text-ink">
          {formatMonthHeading(month)}
        </span>
        <button
          type="button"
          onClick={() => onChangeMonth(shiftMonthKey(month, 1))}
          aria-label="Mes siguiente del calendario de asistencia"
          className="grid size-8 place-items-center rounded-lg border border-line bg-card text-mist transition hover:border-brand hover:text-ink"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[0.68rem] font-semibold uppercase tracking-wider text-fog">
        {CALENDAR_WEEKDAYS.map((wd) => (
          <span key={wd} className="py-1">
            {wd}
          </span>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          if (!cell.inMonth) {
            return (
              <div
                key={cell.iso}
                data-day={cell.iso}
                data-visit-state="outside"
                aria-hidden="true"
                className="grid h-9 place-items-center rounded-lg border border-transparent text-xs text-fog/25 tabular-nums"
              >
                {cell.dayNumber}
              </div>
            );
          }
          const dayVisits = visitsByDay.get(cell.iso);
          const isToday = cell.iso === snapshot.today;
          if (dayVisits && dayVisits.length > 0) {
            const hasQr = dayVisits.some((v) => v.source === "qr");
            const visitState = hasQr ? "qr" : "manual";
            const isSelected = activeDetailDay === cell.iso && inspectedDay !== null;
            const time = formatVisitTime(dayVisits[0].visited_at);
            const label = `${formatFullDay(cell.iso)}: asistió (${hasQr ? "QR" : "manual"}${time ? `, ${time}` : ""})`;
            return (
              <button
                key={cell.iso}
                type="button"
                data-day={cell.iso}
                data-visit-state={visitState}
                title={label}
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => setInspectedDay(cell.iso)}
                className={`grid h-9 place-items-center rounded-lg border text-xs font-semibold tabular-nums text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  hasQr
                    ? "border-emerald-400 bg-emerald-500/35 shadow-[0_0_12px_-4px_rgba(52,211,153,0.75)] hover:bg-emerald-500/50"
                    : "border-sky-400 bg-sky-500/35 shadow-[0_0_12px_-4px_rgba(56,189,248,0.75)] hover:bg-sky-500/50"
                } ${isToday || isSelected ? "ring-2 ring-white/90" : ""}`}
              >
                {cell.dayNumber}
              </button>
            );
          }
          const missed =
            !!activeRange &&
            cell.iso >= activeRange.start &&
            cell.iso < snapshot.today;
          const state = missed ? "missed" : "none";
          const label = `${formatFullDay(cell.iso)}: ${missed ? "sin visita registrada dentro de la vigencia" : "sin entrada"}`;
          return (
            <div
              key={cell.iso}
              data-day={cell.iso}
              data-visit-state={state}
              title={label}
              aria-label={label}
              className={`grid h-9 place-items-center rounded-lg border text-xs tabular-nums ${
                missed
                  ? "border-brand/30 bg-brand/10 text-fog"
                  : "border-line/40 bg-paper/45 text-fog"
              } ${isToday ? "font-bold text-white ring-2 ring-white/75" : ""}`}
            >
              {cell.dayNumber}
            </div>
          );
        })}
      </div>

      <p className="mt-2.5 flex items-center gap-1.5 text-xs text-mist">
        <Clock className="size-3.5 shrink-0 text-fog" aria-hidden="true" />
        {activeDetailDay && primaryVisit ? (
          <span>
            {inspectedDay ? "Entrada:" : "Última entrada:"}{" "}
            <strong className="text-ink">
              {formatPlanDate(activeDetailDay, "es")}
            </strong>
            {formatVisitTime(primaryVisit.visited_at)
              ? ` · ${formatVisitTime(primaryVisit.visited_at)}`
              : ""}{" "}
            · {primaryVisit.source === "qr" ? "QR" : "Manual"}
          </span>
        ) : (
          <span className="text-fog">Sin entradas registradas todavía.</span>
        )}
      </p>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-line/60 pt-2.5 text-[0.7rem] text-mist">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-emerald-400 bg-emerald-500/45" />
          Asistió (QR)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-sky-400 bg-sky-500/45" />
          Asistió (manual)
        </span>
        {snapshot.active && !snapshot.isDayPassActive && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-brand/40 bg-brand/15" />
            Sin visita
          </span>
        )}
      </div>

      {visits.length >= 60 && (
        <p className="mt-1.5 text-[0.68rem] text-fog">
          Mostrando hasta las últimas 60 entradas registradas.
        </p>
      )}
    </div>
  );
}

/**
 * Vista estructurada de vigencias de un cliente:
 * - Separa la vigencia actual (con recorrido y barra) de las vigencias que no tiene.
 * - Muestra tarjetas claras para Pase del día, Semana, Quincena y Mes con la
 *   fecha exacta en la que SQL (`plan_register_segment`) arranca el nuevo plan
 *   (mañana si hoy ya tiene pase del día pagado).
 * - Incluye en `mode="checkout"` dos calendarios lado a lado: recorrido de la
 *   vigencia y asistencia al gimnasio.
 */
export function ClientValidityHub({
  mode,
  clientStatus,
  validity,
  visits,
  plans,
  gymTariffs,
  classTariffs,
  selectedPlanId,
  disabled,
  onSelectTariff,
  onOpenCalendars,
}: ClientValidityHubProps) {
  const snapshot = useMemo(
    () => resolveGymValidity(validity, plans),
    [validity, plans],
  );
  const visitsByDay = useMemo(() => indexVisitsByDay(visits), [visits]);

  const initialMonth = useMemo(() => {
    if (snapshot.active) return isoMonthKey(snapshot.today);
    if (snapshot.upcoming.length > 0) return isoMonthKey(snapshot.upcoming[0].startedOn);
    if (snapshot.lastExpired) return isoMonthKey(snapshot.lastExpired.expiresOn);
    return isoMonthKey(snapshot.today);
  }, [snapshot]);

  const [validityMonth, setValidityMonth] = useState(initialMonth);
  const [attendanceMonth, setAttendanceMonth] = useState(() =>
    isoMonthKey(snapshot.today),
  );
  const [forceCalendars, setForceCalendars] = useState(false);

  const canCharge = !disabled && clientStatus === "active";

  const renewTariff = useMemo(
    () =>
      gymTariffs.find((t) => t.plan.slug === "gimnasio-mensual") ??
      gymTariffs[gymTariffs.length - 1] ??
      null,
    [gymTariffs],
  );

  const activeMatchingTariff = useMemo(() => {
    if (!snapshot.active) return null;
    return (
      gymTariffs.find((t) => t.plan.id === snapshot.active!.planId) ??
      gymTariffs.find(
        (t) => inferGymTier(t.plan, t.plan.duration_days) === snapshot.active!.tier,
      ) ??
      null
    );
  }, [gymTariffs, snapshot.active]);

  // Tarjetas de gimnasio que el cliente NO tiene activas hoy.
  const availableGymTariffs = useMemo(() => {
    if (!snapshot.active) return gymTariffs;
    if (snapshot.isDayPassActive) {
      return gymTariffs.filter(
        (t) => inferGymTier(t.plan, t.plan.duration_days) !== "day",
      );
    }
    return gymTariffs.filter((t) => {
      const tier = inferGymTier(t.plan, t.plan.duration_days);
      return tier !== "day" && tier !== snapshot.active!.tier;
    });
  }, [gymTariffs, snapshot.active, snapshot.isDayPassActive]);

  const selectedGymTariff = useMemo(
    () =>
      selectedPlanId
        ? gymTariffs.find((t) => t.plan.id === selectedPlanId) ?? null
        : null,
    [gymTariffs, selectedPlanId],
  );

  const previewGymWindow = useMemo(() => {
    if (!selectedGymTariff?.plan.duration_days) return null;
    return computePlanWindow(
      snapshot.nextStartOn,
      selectedGymTariff.plan.duration_days,
    );
  }, [selectedGymTariff, snapshot.nextStartOn]);

  const visitsInActiveValidity = useMemo(() => {
    if (!snapshot.active) return 0;
    return countVisitsInRange(
      visitsByDay,
      snapshot.active.startedOn,
      snapshot.active.expiresOn,
    );
  }, [visitsByDay, snapshot.active]);

  const classRows = useMemo(() => {
    const registered = validity?.classes ?? [];
    return [
      ...classTariffs.map((tariff) => ({
        key: tariff.plan.class_id as string,
        label: tariff.buttonLabel,
        access: registered.find((row) => row.key === tariff.plan.class_id),
        tariff: tariff as ValidityTariff | null,
      })),
      ...registered
        .filter(
          (row) => !classTariffs.some((tariff) => tariff.plan.class_id === row.key),
        )
        .map((row) => ({
          key: row.key,
          label: row.label,
          access: row as (typeof registered)[number] | undefined,
          tariff: null,
        })),
    ];
  }, [classTariffs, validity?.classes]);

  const handleSelectGymTariff = (tariff: ValidityTariff) => {
    onSelectTariff(tariff);
    if (tariff.plan.duration_days) {
      const targetMonth = isoMonthKey(snapshot.nextStartOn);
      if (targetMonth !== validityMonth) setValidityMonth(targetMonth);
    }
  };

  if (mode === "overview") {
    const gymAccess = validity?.gym;
    return (
      <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-ink">Vigencias</h3>
            <p className="text-sm text-fog">
              Cada acceso se cobra y vence por separado: gimnasio y disciplinas.
            </p>
          </div>
          {onOpenCalendars && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={onOpenCalendars}
            >
              <CalendarRange className="size-3.5" aria-hidden="true" />
              Ver planes y calendarios
            </Button>
          )}
        </div>

        <ul className="space-y-2.5">
          <li
            className={`space-y-2.5 rounded-xl border p-3.5 ${
              snapshot.active
                ? "border-brand/60 bg-gradient-to-br from-brand/15 via-paper to-paper"
                : "border-line bg-paper/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-ink">Gimnasio</p>
                  {snapshot.active && (
                    <span className="rounded-full border border-brand/60 bg-brand/20 px-2 py-0.5 text-[0.68rem] font-semibold text-brand-300">
                      {snapshot.isDayPassActive
                        ? "Pase del día · Hoy"
                        : `${tierShortLabel(snapshot.active.tier)} · Activa`}
                    </span>
                  )}
                </div>
                <p
                  className={`mt-0.5 text-sm ${
                    gymAccess?.state === "active"
                      ? "text-brand-300"
                      : gymAccess?.state === "expired"
                        ? "text-alert"
                        : "text-fog"
                  }`}
                >
                  {gymAccess
                    ? accessLabel(gymAccess, "es")
                    : "Sin vigencia registrada"}
                  {gymAccess?.expires_on &&
                    gymAccess.state !== "none" &&
                    ` · vence el ${formatPlanDate(gymAccess.expires_on, "es")}`}
                </p>
                {snapshot.active && !snapshot.isDayPassActive && (
                  <p className="mt-0.5 text-xs text-mist">
                    {snapshot.active.elapsedDays}{" "}
                    {snapshot.active.elapsedDays === 1 ? "recorrido" : "recorridos"}{" "}
                    · {snapshot.active.remainingDays}{" "}
                    {snapshot.active.remainingDays === 1 ? "restante" : "restantes"}{" "}
                    de {snapshot.active.totalDays} {dayWord(snapshot.active.totalDays)}
                  </p>
                )}
              </div>
              {renewTariff ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="shrink-0"
                  disabled={!canCharge}
                  onClick={() => onSelectTariff(renewTariff)}
                >
                  Cobrar Gimnasio · {formatMoney(renewTariff.amount, "NIO")}
                </Button>
              ) : (
                <p className="text-xs text-fog">
                  Sin tarifa configurada para este acceso.
                </p>
              )}
            </div>
            {snapshot.active && !snapshot.isDayPassActive && (
              <ProgressStrip
                elapsed={snapshot.active.elapsedDays}
                total={snapshot.active.totalDays}
                label={`Avance de vigencia de gimnasio: ${snapshot.active.elapsedDays} de ${snapshot.active.totalDays} días`}
              />
            )}
          </li>

          {classRows.map((row) => (
            <li
              key={row.key}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper/60 p-3.5"
            >
              <div className="min-w-0">
                <p className="font-semibold text-ink">{row.label}</p>
                <p
                  className={`text-sm ${
                    row.access?.state === "active"
                      ? "text-brand-300"
                      : row.access?.state === "expired"
                        ? "text-alert"
                        : "text-fog"
                  }`}
                >
                  {row.access
                    ? accessLabel(row.access, "es")
                    : "Sin vigencia registrada"}
                  {row.access?.expires_on &&
                    row.access.state !== "none" &&
                    ` · vence el ${formatPlanDate(row.access.expires_on, "es")}`}
                </p>
              </div>
              {row.tariff ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  disabled={!canCharge}
                  onClick={() => onSelectTariff(row.tariff!)}
                >
                  Cobrar {row.label} · {formatMoney(row.tariff.amount, "NIO")}
                </Button>
              ) : (
                <p className="text-xs text-fog">
                  Sin tarifa configurada para este acceso.
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  // ---- MODO CHECKOUT (Venta presencial / Cobrar un servicio) ----
  const isMultiDayActive = !!snapshot.active && !snapshot.isDayPassActive;
  const hasCalendarData =
    !!snapshot.active ||
    snapshot.upcoming.length > 0 ||
    !!snapshot.lastExpired ||
    visits.length > 0 ||
    previewGymWindow !== null;
  const showCalendars = hasCalendarData || forceCalendars;
  const calendarsFirst = isMultiDayActive || snapshot.upcoming.length > 0;
  const startOffset = describeStartOffset(snapshot.nextStartOn, snapshot.today);

  const availableHeading = snapshot.isDayPassActive
    ? `Elegí un plan de gimnasio (cuenta desde ${startOffset})`
    : isMultiDayActive
      ? "Otras vigencias de gimnasio (no activas)"
      : "Vigencias de gimnasio disponibles";

  const availableSection = availableGymTariffs.length > 0 && (
    <div className="space-y-2.5" aria-label={availableHeading}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-mist">
          {availableHeading}
        </h4>
        {snapshot.chainEndOn && (
          <span className="text-xs text-fog">
            Se encadena después del {formatShortDay(snapshot.chainEndOn)}
          </span>
        )}
      </div>
      <div
        className={`grid gap-3 ${
          availableGymTariffs.length === 1
            ? "sm:grid-cols-1"
            : availableGymTariffs.length === 2
              ? "sm:grid-cols-2"
              : availableGymTariffs.length === 3
                ? "sm:grid-cols-3"
                : "sm:grid-cols-2 xl:grid-cols-4"
        }`}
      >
        {availableGymTariffs.map((tariff) => {
          const tier = inferGymTier(tariff.plan, tariff.plan.duration_days);
          const isSelected = selectedPlanId === tariff.plan.id;
          const duration = tariff.plan.duration_days ?? null;
          const window = duration
            ? computePlanWindow(snapshot.nextStartOn, duration)
            : null;
          const startsTomorrow =
            window !== null && diffIsoDays(snapshot.today, window.startsOn) === 1;
          const startsToday =
            window !== null && window.startsOn === snapshot.today;
          return (
            <button
              key={tariff.plan.id}
              type="button"
              disabled={!canCharge}
              aria-pressed={isSelected}
              data-plan-card={tariff.plan.slug ?? tariff.plan.id}
              data-selected={isSelected ? "true" : "false"}
              onClick={() => handleSelectGymTariff(tariff)}
              className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50 ${
                isSelected
                  ? "border-brand bg-gradient-to-br from-brand/20 via-brand/10 to-paper ring-2 ring-white/85 shadow-[0_0_28px_-10px_rgba(255,42,52,0.85)]"
                  : "border-line bg-paper/75 hover:-translate-y-0.5 hover:border-brand/70 hover:bg-brand/5"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">
                    {tierShortLabel(tier)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold ${
                      isSelected
                        ? "border-white/40 bg-brand text-white"
                        : "border-line bg-card text-fog"
                    }`}
                  >
                    {duration ? `${duration} ${dayWord(duration)}` : "Sin plazo"}
                  </span>
                </div>
                <p className="mt-2.5 text-2xl font-bold tracking-tight text-ink tabular-nums">
                  {formatMoney(tariff.amount, tariff.currency)}
                </p>
                {window ? (
                  <p
                    className={`mt-1.5 text-xs leading-snug ${
                      startsTomorrow ? "font-semibold text-emerald-300" : "text-mist"
                    }`}
                  >
                    {window.days === 1 && startsToday
                      ? `Solo hoy · ${formatShortDay(window.startsOn)}`
                      : `${capitalize(describeStartOffset(window.startsOn, snapshot.today))} · ${formatShortDay(window.startsOn)} – ${formatShortDay(window.expiresOn)}`}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-fog">
                    Cobro directo sin vigencia.
                  </p>
                )}
              </div>
              <span
                className={`mt-3.5 inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isSelected
                    ? "text-brand-300"
                    : "text-fog transition group-hover:text-brand-300"
                }`}
              >
                {isSelected ? (
                  <>
                    <Check className="size-3.5" aria-hidden="true" />
                    Seleccionada para cobrar
                  </>
                ) : (
                  <>
                    Elegir para cobrar
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const calendarsSection = showCalendars ? (
    <div className="grid gap-4 lg:grid-cols-2">
      <ValidityCalendar
        snapshot={snapshot}
        preview={previewGymWindow}
        previewName={selectedGymTariff?.plan.name_es ?? null}
        month={validityMonth}
        onChangeMonth={setValidityMonth}
      />
      <AttendanceCalendar
        snapshot={snapshot}
        visits={visits}
        visitsByDay={visitsByDay}
        month={attendanceMonth}
        onChangeMonth={setAttendanceMonth}
      />
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-paper/45 px-4 py-3 text-xs text-fog">
      <span>
        Todavía no tiene vigencias ni entradas previas. Elegí una tarjeta arriba
        para ver sus fechas en el calendario.
      </span>
      <button
        type="button"
        onClick={() => setForceCalendars(true)}
        className="font-semibold text-brand-300 underline-offset-2 hover:underline"
      >
        Mostrar calendarios
      </button>
    </div>
  );

  const renewSelected =
    !!activeMatchingTariff && selectedPlanId === activeMatchingTariff.plan.id;

  return (
    <section
      aria-label="Vigencias y asistencia"
      className="space-y-5 rounded-2xl border border-brand/25 bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-ink">Vigencias</h3>
          <p className="text-xs text-fog sm:text-sm">
            Revisá la vigencia actual del cliente y tocá una tarjeta para cargar
            el cobro con sus fechas exactas.
          </p>
        </div>
        <span className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-medium text-mist">
          Hoy · {formatPlanDate(snapshot.today, "es")}
        </span>
      </div>

      {/* 1. Vigencia actual (la que TIENE) */}
      <div className="space-y-2.5" aria-label="Vigencia actual">
        <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-mist">
          Vigencia actual
        </h4>

        {isMultiDayActive && snapshot.active ? (
          <div
            data-active-validity={snapshot.active.tier}
            className="space-y-4 rounded-2xl border border-brand/70 bg-gradient-to-br from-brand/20 via-card to-paper p-4 shadow-[0_0_34px_-14px_rgba(225,29,38,0.75)] sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-brand px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-white">
                    <Sparkles className="size-3" aria-hidden="true" />
                    Vigente · Plan actual
                  </span>
                  <span className="rounded-full border border-brand/45 bg-paper/80 px-2.5 py-0.5 text-[0.7rem] font-semibold text-brand-300">
                    {snapshot.active.remainingDays === 1
                      ? "Último día · vence hoy"
                      : `Día ${snapshot.active.currentDay} de ${snapshot.active.totalDays}`}
                  </span>
                </div>
                <p className="text-xl font-bold text-ink">
                  {snapshot.active.planName}
                </p>
                <p className="text-xs text-mist sm:text-sm">
                  Del{" "}
                  <strong className="text-ink">
                    {formatPlanDate(snapshot.active.startedOn, "es")}
                  </strong>{" "}
                  al{" "}
                  <strong className="text-ink">
                    {formatPlanDate(snapshot.active.expiresOn, "es")}
                  </strong>
                </p>
              </div>
              {activeMatchingTariff && (
                <Button
                  type="button"
                  variant={renewSelected ? "white" : "primary"}
                  size="sm"
                  disabled={!canCharge}
                  aria-pressed={renewSelected}
                  onClick={() => handleSelectGymTariff(activeMatchingTariff)}
                  className={renewSelected ? "ring-2 ring-brand" : undefined}
                >
                  {renewSelected ? (
                    <>
                      <Check className="size-3.5" aria-hidden="true" />
                      Renovar {activeMatchingTariff.buttonLabel} ·{" "}
                      {formatMoney(activeMatchingTariff.amount, "NIO")}
                    </>
                  ) : (
                    <>
                      Renovar {activeMatchingTariff.buttonLabel} ·{" "}
                      {formatMoney(activeMatchingTariff.amount, "NIO")}
                    </>
                  )}
                </Button>
              )}
            </div>

            <div className="space-y-2">
              <ProgressStrip
                elapsed={snapshot.active.elapsedDays}
                total={snapshot.active.totalDays}
                label={`Recorrido de ${snapshot.active.planName}: ${snapshot.active.elapsedDays} recorridos de ${snapshot.active.totalDays} días`}
              />
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-brand/35 bg-paper/75 px-3 py-2">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-fog">
                    Recorridos
                  </p>
                  <p className="mt-0.5 text-base font-bold text-brand-300 tabular-nums sm:text-lg">
                    {snapshot.active.elapsedDays}{" "}
                    <span className="text-xs font-medium">
                      {dayWord(snapshot.active.elapsedDays)}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-400/35 bg-paper/75 px-3 py-2">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-fog">
                    Restantes
                  </p>
                  <p className="mt-0.5 text-base font-bold text-emerald-300 tabular-nums sm:text-lg">
                    {snapshot.active.remainingDays}{" "}
                    <span className="text-xs font-medium">
                      {dayWord(snapshot.active.remainingDays)}
                    </span>
                  </p>
                  <p className="text-[0.65rem] text-fog">incluye hoy</p>
                </div>
                <div className="rounded-xl border border-sky-400/35 bg-paper/75 px-3 py-2">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-fog">
                    Asistió
                  </p>
                  <p className="mt-0.5 text-base font-bold text-sky-300 tabular-nums sm:text-lg">
                    {visitsInActiveValidity}{" "}
                    <span className="text-xs font-medium">
                      {dayWord(visitsInActiveValidity)}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : snapshot.isDayPassActive && snapshot.active ? (
          <div
            data-active-validity="day"
            className="space-y-3 rounded-2xl border border-brand/70 bg-gradient-to-br from-brand/20 via-card to-paper p-4 shadow-[0_0_30px_-14px_rgba(225,29,38,0.7)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-brand px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-white">
                  Vigente hoy · Pase del día
                </span>
                <p className="text-lg font-bold text-ink">
                  {snapshot.active.planName}
                </p>
                <p className="text-xs text-mist">
                  Válido solo hoy, {formatPlanDate(snapshot.today, "es")} (1 día).
                </p>
              </div>
            </div>
            <p className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100 sm:text-sm">
              <strong className="text-white">El día de hoy ya está pagado.</strong>{" "}
              {snapshot.upcoming.length === 0
                ? `Si le vendés semana, quincena o mes ahora, contará a partir de ${describeStartPhrase(snapshot.nextStartOn, snapshot.today)} para no perder este pase.`
                : `Ya tiene una vigencia programada; un plan nuevo empezará ${describeStartPhrase(snapshot.nextStartOn, snapshot.today)}.`}
            </p>
          </div>
        ) : snapshot.upcoming.length > 0 ? (
          <div
            data-active-validity="upcoming"
            className="rounded-2xl border border-sky-400/50 bg-sky-500/10 p-4"
          >
            <span className="inline-flex rounded-full border border-sky-400/60 bg-sky-500/20 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-sky-200">
              Programada
            </span>
            <p className="mt-1.5 text-lg font-bold text-ink">
              {snapshot.upcoming[0].planName}
            </p>
            <p className="text-xs text-mist sm:text-sm">
              Empieza{" "}
              <strong className="text-ink">
                {describeStartPhrase(snapshot.upcoming[0].startedOn, snapshot.today)}
              </strong>{" "}
              al{" "}
              <strong className="text-ink">
                {formatPlanDate(snapshot.upcoming[0].expiresOn, "es")}
              </strong>{" "}
              ({snapshot.upcoming[0].totalDays} {dayWord(snapshot.upcoming[0].totalDays)}).
            </p>
          </div>
        ) : snapshot.lastExpired ? (
          <div
            data-active-validity="expired"
            className="rounded-2xl border border-alert/45 bg-alert/10 p-4"
          >
            <span className="inline-flex rounded-full border border-alert/60 bg-paper/70 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-alert">
              Vigencia vencida
            </span>
            <p className="mt-1.5 text-base font-bold text-ink">
              {snapshot.lastExpired.planName}
            </p>
            <p className="text-xs text-mist sm:text-sm">
              Venció el{" "}
              <strong className="text-ink">
                {formatPlanDate(snapshot.lastExpired.expiresOn, "es")}
              </strong>
              . Cualquier plan que cobrés abajo arranca hoy.
            </p>
          </div>
        ) : (
          <div
            data-active-validity="none"
            className="rounded-2xl border border-line bg-paper/65 p-4"
          >
            <span className="inline-flex rounded-full border border-line bg-card px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-fog">
              Sin vigencia activa
            </span>
            <p className="mt-1.5 text-sm text-mist">
              No tiene vigencia de gimnasio registrada. Elegí una tarjeta abajo
              para activarla desde hoy ({formatPlanDate(snapshot.today, "es")}).
            </p>
          </div>
        )}

        {snapshot.active && snapshot.upcoming.length > 0 && (
          <ul className="space-y-1.5">
            {snapshot.upcoming.map((seg) => (
              <li
                key={seg.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-100"
              >
                <span>
                  <strong className="text-white">Siguiente programada:</strong>{" "}
                  {seg.planName} · del {formatPlanDate(seg.startedOn, "es")} al{" "}
                  {formatPlanDate(seg.expiresOn, "es")}
                </span>
                <span className="rounded-full border border-sky-400/40 bg-paper/60 px-2 py-0.5 font-semibold">
                  {seg.totalDays} {dayWord(seg.totalDays)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 2 y 3. Calendarios y tarjetas disponibles */}
      {calendarsFirst ? (
        <>
          {calendarsSection}
          {availableSection}
        </>
      ) : (
        <>
          {availableSection}
          {calendarsSection}
        </>
      )}

      {/* 4. Disciplinas (vigencia independiente del gimnasio) */}
      {classRows.length > 0 && (
        <div className="space-y-2.5 border-t border-line/70 pt-4">
          <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-mist">
            Disciplinas (vigencia independiente)
          </h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {classRows.map((row) => {
              const isSelected =
                !!row.tariff && selectedPlanId === row.tariff.plan.id;
              const progress = activeClassProgress(row.access, snapshot.today);
              const classChain = row.tariff
                ? resolveNextClassStartOn(validity, row.key, snapshot.today)
                : null;
              const classWindow =
                row.tariff?.plan.duration_days && classChain
                  ? computePlanWindow(
                      classChain.nextStartOn,
                      row.tariff.plan.duration_days,
                    )
                  : null;
              return (
                <div
                  key={row.key}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 ${
                    isSelected
                      ? "border-brand bg-brand/15 ring-2 ring-white/80"
                      : row.access?.state === "active"
                        ? "border-brand/45 bg-brand/5"
                        : "border-line bg-paper/70"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-ink">{row.label}</p>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold ${
                          row.access?.state === "active"
                            ? "border-brand/50 bg-brand/20 text-brand-300"
                            : row.access?.state === "expired"
                              ? "border-alert/50 text-alert"
                              : "border-line bg-card text-fog"
                        }`}
                      >
                        {row.access?.state === "active"
                          ? "Vigente"
                          : row.access?.state === "upcoming"
                            ? "Programada"
                            : row.access?.state === "expired"
                              ? "Vencida"
                              : "Sin vigencia"}
                      </span>
                    </div>
                    <p className="text-xs text-mist">
                      {row.access
                        ? accessLabel(row.access, "es")
                        : "Sin vigencia registrada"}
                      {row.access?.expires_on &&
                        row.access.state !== "none" &&
                        ` · vence el ${formatPlanDate(row.access.expires_on, "es")}`}
                    </p>
                    {progress && (
                      <div className="space-y-1 pt-1">
                        <ProgressStrip
                          elapsed={progress.elapsed}
                          total={progress.total}
                          label={`Avance de ${row.label}: ${progress.elapsed} de ${progress.total} días`}
                        />
                        <p className="text-[0.7rem] text-fog">
                          {progress.elapsed} recorridos · {progress.remaining}{" "}
                          restantes
                        </p>
                      </div>
                    )}
                    {classWindow && row.access?.state === "active" && (
                      <p className="text-[0.72rem] text-emerald-300">
                        Renovación: inicia{" "}
                        {describeStartOffset(classWindow.startsOn, snapshot.today)}{" "}
                        ({formatShortDay(classWindow.startsOn)} –{" "}
                        {formatShortDay(classWindow.expiresOn)})
                      </p>
                    )}
                  </div>
                  {row.tariff ? (
                    <Button
                      type="button"
                      variant={isSelected ? "primary" : "outline"}
                      size="sm"
                      disabled={!canCharge}
                      aria-pressed={isSelected}
                      onClick={() => onSelectTariff(row.tariff!)}
                      className="w-full justify-center"
                    >
                      {isSelected && <Check className="size-3.5" aria-hidden="true" />}
                      Cobrar {row.label} · {formatMoney(row.tariff.amount, "NIO")}
                    </Button>
                  ) : (
                    <p className="text-xs text-fog">
                      Sin tarifa configurada para este acceso.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
