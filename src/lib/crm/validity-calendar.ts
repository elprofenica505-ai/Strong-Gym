import type { CrmOptions, PlanSegment, PlanValidity, Visit } from "@/lib/crm/types";
import { formatPlanDate } from "@/lib/crm/validity";

export type GymTier = "day" | "week" | "fortnight" | "month" | "custom";

export interface ResolvedSegment {
  id: string;
  planId: string;
  planName: string;
  tier: GymTier;
  startedOn: string;
  expiresOn: string;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  /** Día actual dentro del periodo (1-based cuando está activo). */
  currentDay: number;
}

export interface PlanWindow {
  startsOn: string;
  expiresOn: string;
  days: number;
}

export interface GymValiditySnapshot {
  today: string;
  active: ResolvedSegment | null;
  upcoming: ResolvedSegment[];
  lastExpired: ResolvedSegment | null;
  allSegments: ResolvedSegment[];
  /** Última fecha vigente o programada (`expires_on >= today`), si existe. */
  chainEndOn: string | null;
  /** Fecha exacta en la que SQL (`plan_register_segment`) iniciará el próximo plan. */
  nextStartOn: string;
  isDayPassActive: boolean;
  activeTier: GymTier | null;
}

export interface CalendarCell {
  iso: string;
  dayNumber: number;
  inMonth: boolean;
}

export type ValidityDayState =
  | "today_active"
  | "elapsed"
  | "remaining"
  | "upcoming"
  | "preview"
  | "expired"
  | "today"
  | "none";

export const CALENDAR_WEEKDAYS = [
  "Lun",
  "Mar",
  "Mié",
  "Jue",
  "Vie",
  "Sáb",
  "Dom",
] as const;

const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH_RE = /^(\d{4})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function isIsoDay(value: unknown): value is string {
  return typeof value === "string" && ISO_DAY_RE.test(value);
}

function toUtcNoon(day: string): number {
  const match = ISO_DAY_RE.exec(day);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
}

function fromUtcNoon(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Fecha local `YYYY-MM-DD` en `America/Managua`. */
export function managuaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Managua",
  }).format(now);
}

export function addIsoDays(day: string, delta: number): string {
  const ms = toUtcNoon(day);
  if (Number.isNaN(ms)) return day;
  return fromUtcNoon(ms + delta * DAY_MS);
}

/** Diferencia en días calendario (`to - from`). */
export function diffIsoDays(from: string, to: string): number {
  const a = toUtcNoon(from);
  const b = toUtcNoon(to);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / DAY_MS);
}

export function isoMonthKey(day: string): string {
  return isIsoDay(day) ? day.slice(0, 7) : managuaToday().slice(0, 7);
}

export function shiftMonthKey(ym: string, delta: number): string {
  const match = ISO_MONTH_RE.exec(ym);
  if (!match) return ym;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1, 12, 0, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthHeading(ym: string): string {
  const match = ISO_MONTH_RE.exec(ym);
  if (!match) return ym;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1, 12, 0, 0));
  const raw = new Intl.DateTimeFormat("es-NI", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
  return raw ? raw[0].toUpperCase() + raw.slice(1) : raw;
}

export function formatMonthShort(ym: string): string {
  const match = ISO_MONTH_RE.exec(ym);
  if (!match) return ym;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1, 12, 0, 0));
  return new Intl.DateTimeFormat("es-NI", {
    month: "long",
    timeZone: "UTC",
  }).format(d);
}

export function formatShortDay(day: string): string {
  const ms = toUtcNoon(day);
  if (Number.isNaN(ms)) return day;
  return new Intl.DateTimeFormat("es-NI", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(ms));
}

export function formatFullDay(day: string): string {
  const ms = toUtcNoon(day);
  if (Number.isNaN(ms)) return day;
  return new Intl.DateTimeFormat("es-NI", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

export function formatVisitTime(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("es-NI", {
    timeZone: "America/Managua",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

/** Grilla mensual completa (lunes a domingo) con celdas vecinas para alinear semanas. */
export function buildMonthCells(ym: string): CalendarCell[] {
  const match = ISO_MONTH_RE.exec(ym);
  if (!match) return [];
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const firstMs = Date.UTC(year, monthIndex, 1, 12, 0, 0);
  const firstWeekday = (new Date(firstMs).getUTCDay() + 6) % 7; // 0 = lunes
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0, 12, 0, 0)).getUTCDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const startMs = firstMs - firstWeekday * DAY_MS;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const ms = startMs + i * DAY_MS;
    const d = new Date(ms);
    cells.push({
      iso: fromUtcNoon(ms),
      dayNumber: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex && d.getUTCFullYear() === year,
    });
  }
  return cells;
}

type PlanCatalogItem = CrmOptions["plans"][number];

export function inferGymTier(
  plan: PlanCatalogItem | undefined,
  totalDays?: number | null,
): GymTier {
  if (plan) {
    if (plan.slug === "pase-del-dia" || plan.period === "session") return "day";
    if (plan.slug === "gimnasio-semanal" || plan.period === "week") return "week";
    if (plan.slug === "gimnasio-quincenal" || plan.period === "fortnight")
      return "fortnight";
    if (plan.slug === "gimnasio-mensual" || plan.period === "month") return "month";
    if (plan.duration_days === 1) return "day";
  }
  if (typeof totalDays === "number" && totalDays > 0) {
    if (totalDays === 1) return "day";
    if (totalDays <= 8) return "week";
    if (totalDays <= 16) return "fortnight";
    if (totalDays >= 28 && totalDays <= 31) return "month";
  }
  return "custom";
}

export function tierShortLabel(tier: GymTier): string {
  switch (tier) {
    case "day":
      return "Pase del día";
    case "week":
      return "Semana";
    case "fortnight":
      return "Quincena";
    case "month":
      return "Mes";
    default:
      return "Plan de gimnasio";
  }
}

function buildResolvedSegment(
  seg: Pick<PlanSegment, "id" | "plan_id" | "started_on" | "expires_on">,
  planById: Map<string, PlanCatalogItem>,
  today: string,
): ResolvedSegment | null {
  if (!isIsoDay(seg.started_on) || !isIsoDay(seg.expires_on)) return null;
  const totalDays = Math.max(1, diffIsoDays(seg.started_on, seg.expires_on) + 1);
  const plan = planById.get(seg.plan_id);
  const tier = inferGymTier(plan, totalDays);
  let elapsedDays = 0;
  let remainingDays = totalDays;
  let currentDay = 0;
  if (today > seg.expires_on) {
    elapsedDays = totalDays;
    remainingDays = 0;
    currentDay = totalDays;
  } else if (today >= seg.started_on) {
    elapsedDays = Math.max(0, Math.min(totalDays, diffIsoDays(seg.started_on, today)));
    remainingDays = Math.max(0, diffIsoDays(today, seg.expires_on) + 1);
    currentDay = Math.min(totalDays, elapsedDays + 1);
  }
  return {
    id: seg.id,
    planId: seg.plan_id,
    planName: plan?.name_es ?? tierShortLabel(tier),
    tier,
    startedOn: seg.started_on,
    expiresOn: seg.expires_on,
    totalDays,
    elapsedDays,
    remainingDays,
    currentDay,
  };
}

/**
 * Resume la vigencia de gimnasio de un cliente replicando la misma regla que
 * PostgreSQL (`plan_class_state` y `plan_register_segment`): si existe un
 * tramo con `expires_on >= today` (incluido un pase del día de hoy), el
 * siguiente plan arranca el día inmediato posterior (`max(expires_on) + 1`).
 */
export function resolveGymValidity(
  validity: PlanValidity | null | undefined,
  plans: CrmOptions["plans"],
  fallbackToday?: string,
): GymValiditySnapshot {
  const today = isIsoDay(validity?.today)
    ? validity.today
    : isIsoDay(fallbackToday)
      ? fallbackToday
      : managuaToday();
  const planById = new Map(plans.map((p) => [p.id, p] as const));

  const rawGym = (validity?.segments ?? []).filter(
    (s) => s.access === "gym" && !s.class_id && isIsoDay(s.started_on) && isIsoDay(s.expires_on),
  );

  // Compatibilidad si una lectura no trae `segments` pero sí `gym`.
  if (
    rawGym.length === 0 &&
    validity?.gym &&
    validity.gym.state !== "none" &&
    isIsoDay(validity.gym.starts_on) &&
    isIsoDay(validity.gym.expires_on)
  ) {
    rawGym.push({
      id: `gym:${validity.gym.starts_on}:${validity.gym.expires_on}`,
      plan_id: validity.gym.plan_id ?? "",
      access: "gym",
      class_id: null,
      class_name: null,
      started_on: validity.gym.starts_on,
      expires_on: validity.gym.expires_on,
      price: null,
      currency: "NIO",
    });
  }

  const allSegments = rawGym
    .map((seg) => buildResolvedSegment(seg, planById, today))
    .filter((seg): seg is ResolvedSegment => seg !== null)
    .sort(
      (a, b) =>
        a.startedOn.localeCompare(b.startedOn) ||
        a.expiresOn.localeCompare(b.expiresOn),
    );

  const activeCandidates = allSegments.filter(
    (s) => s.startedOn <= today && s.expiresOn >= today,
  );
  const active =
    activeCandidates.length > 0
      ? activeCandidates.reduce((best, cur) =>
          cur.expiresOn > best.expiresOn ? cur : best,
        )
      : null;

  const upcoming = allSegments.filter((s) => s.startedOn > today);
  const expiredCandidates = allSegments.filter((s) => s.expiresOn < today);
  const lastExpired =
    !active && expiredCandidates.length > 0
      ? expiredCandidates.reduce((best, cur) =>
          cur.expiresOn > best.expiresOn ? cur : best,
        )
      : null;

  let chainEndOn: string | null = null;
  for (const seg of allSegments) {
    if (seg.expiresOn >= today && (!chainEndOn || seg.expiresOn > chainEndOn)) {
      chainEndOn = seg.expiresOn;
    }
  }
  const nextStartOn = chainEndOn ? addIsoDays(chainEndOn, 1) : today;
  const isDayPassActive = !!active && active.tier === "day";

  return {
    today,
    active,
    upcoming,
    lastExpired,
    allSegments,
    chainEndOn,
    nextStartOn,
    isDayPassActive,
    activeTier: active?.tier ?? null,
  };
}

/** Próxima fecha de inicio para una disciplina (encadena dentro de la misma clase). */
export function resolveNextClassStartOn(
  validity: PlanValidity | null | undefined,
  classId: string,
  fallbackToday?: string,
): { today: string; chainEndOn: string | null; nextStartOn: string } {
  const today = isIsoDay(validity?.today)
    ? validity.today
    : isIsoDay(fallbackToday)
      ? fallbackToday
      : managuaToday();
  let chainEndOn: string | null = null;
  for (const seg of validity?.segments ?? []) {
    if (
      seg.class_id === classId &&
      isIsoDay(seg.expires_on) &&
      seg.expires_on >= today &&
      (!chainEndOn || seg.expires_on > chainEndOn)
    ) {
      chainEndOn = seg.expires_on;
    }
  }
  if (!chainEndOn) {
    const access = (validity?.classes ?? []).find((c) => c.key === classId);
    if (
      access &&
      isIsoDay(access.expires_on) &&
      access.expires_on >= today
    ) {
      chainEndOn = access.expires_on;
    }
  }
  return {
    today,
    chainEndOn,
    nextStartOn: chainEndOn ? addIsoDays(chainEndOn, 1) : today,
  };
}

export function computePlanWindow(startOn: string, durationDays: number): PlanWindow {
  const safeDays = Math.max(1, Math.trunc(durationDays));
  return {
    startsOn: startOn,
    expiresOn: addIsoDays(startOn, safeDays - 1),
    days: safeDays,
  };
}

export function describeStartOffset(startsOn: string, today: string): string {
  const diff = diffIsoDays(today, startsOn);
  if (diff <= 0) return "hoy";
  if (diff === 1) return "mañana";
  return `el ${formatShortDay(startsOn)}`;
}

export function describeStartPhrase(startsOn: string, today: string): string {
  const diff = diffIsoDays(today, startsOn);
  if (diff <= 0) return `hoy (${formatPlanDate(startsOn, "es")})`;
  if (diff === 1) return `mañana (${formatPlanDate(startsOn, "es")})`;
  return `el ${formatPlanDate(startsOn, "es")}`;
}

export function classifyValidityDay(
  day: string,
  snapshot: GymValiditySnapshot,
  preview?: PlanWindow | null,
): ValidityDayState {
  if (
    snapshot.active &&
    day >= snapshot.active.startedOn &&
    day <= snapshot.active.expiresOn
  ) {
    if (day === snapshot.today) return "today_active";
    if (day < snapshot.today) return "elapsed";
    return "remaining";
  }
  if (
    snapshot.upcoming.some((seg) => day >= seg.startedOn && day <= seg.expiresOn)
  ) {
    return "upcoming";
  }
  if (preview && day >= preview.startsOn && day <= preview.expiresOn) {
    return "preview";
  }
  if (
    !snapshot.active &&
    snapshot.lastExpired &&
    day >= snapshot.lastExpired.startedOn &&
    day <= snapshot.lastExpired.expiresOn
  ) {
    return "expired";
  }
  if (day === snapshot.today) return "today";
  return "none";
}

export function indexVisitsByDay(visits: Visit[]): Map<string, Visit[]> {
  const map = new Map<string, Visit[]>();
  for (const visit of visits) {
    const day = isIsoDay(visit.local_day)
      ? visit.local_day
      : visit.visited_at
        ? managuaToday(new Date(visit.visited_at))
        : "";
    if (!isIsoDay(day)) continue;
    const list = map.get(day);
    if (list) list.push(visit);
    else map.set(day, [visit]);
  }
  return map;
}

export function countVisitsInRange(
  visitsByDay: Map<string, Visit[]>,
  startOn: string,
  endOn: string,
): number {
  let count = 0;
  for (const day of visitsByDay.keys()) {
    if (day >= startOn && day <= endOn) count++;
  }
  return count;
}

export function countVisitsInMonth(
  visitsByDay: Map<string, Visit[]>,
  ym: string,
): number {
  const prefix = `${ym}-`;
  let count = 0;
  for (const day of visitsByDay.keys()) {
    if (day.startsWith(prefix)) count++;
  }
  return count;
}
