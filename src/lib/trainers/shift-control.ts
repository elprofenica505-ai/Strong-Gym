/**
 * Lógica pura de control de turnos para entrenamiento personal.
 * Sin `server-only` ni dependencias de red para reutilizarse en cliente, servidor y pruebas.
 *
 * Convención de intervalos: semiabiertos `[inicio, fin)` en zona horaria `America/Managua`.
 * Ejemplo por defecto:
 *   - Matutino:   06:00 <= hora < 13:00
 *   - Vespertino: 13:00 <= hora < 21:00
 *   - Sábados:    desactivado por defecto (solo lunes a viernes); domingos nunca aplican.
 */

export type WorkShift = "morning" | "evening";

export type OverlapEventKind =
  | "check_in"
  | "edit_routine"
  | "edit_goal"
  | "edit_measurement";

export interface TrainerShiftSettings {
  morningStart: string;
  morningEnd: string;
  eveningStart: string;
  eveningEnd: string;
  applySaturdays: boolean;
}

export const DEFAULT_TRAINER_SHIFT_SETTINGS: TrainerShiftSettings = {
  morningStart: "06:00",
  morningEnd: "13:00",
  eveningStart: "13:00",
  eveningEnd: "21:00",
  applySaturdays: false,
};

export interface TrainerShiftException {
  id: string;
  trainerId: string;
  trainerName: string;
  exceptionDate: string;
  reason: string;
}

export interface PersonalTrainingOverlapEvent {
  id: string;
  eventKind: OverlapEventKind;
  trainerId: string;
  trainerName: string;
  clientId: string;
  clientName: string;
  localDay: string;
  localTime: string;
  trainerShift: WorkShift;
  detectedShift: WorkShift;
  detail: string;
  createdAt: string;
}

export interface ClientVisitPattern {
  morning: number;
  evening: number;
  other: number;
  totalClassified: number;
}

export interface PersonalTrainingThermometerRow {
  trainerId: string;
  trainerName: string;
  clientId: string;
  clientName: string;
  trainerShift: WorkShift;
  oppositeShiftVisits: number;
  sameShiftVisits: number;
  editsDuringShift: number;
  status: "normal" | "revisar";
}

export interface TrainerFloorRow {
  clientId: string;
  fullName: string;
  planName: string | null;
  visits30d: number;
  visitedToday: boolean;
  lastMeasuredOn: string | null;
  isMyPersonalized: boolean;
  isAssigned: boolean;
}

export interface TrainerFloorActivityRow {
  trainerId: string;
  trainerName: string;
  floorMeasurements: number;
  personalizedMeasurements: number;
  uniqueClients: number;
}

export interface TrainerShiftControlData {
  settings: TrainerShiftSettings;
  exceptions: TrainerShiftException[];
  events: PersonalTrainingOverlapEvent[];
  thermometer: PersonalTrainingThermometerRow[];
  floorActivity?: TrainerFloorActivityRow[];
  clientPatterns30d: Record<string, ClientVisitPattern>;
  monthLabel: string;
  todayLocal: string;
}

export interface TrainerShiftNotice {
  active: true;
  usualShift: WorkShift;
  personalShift: WorkShift;
  inWorkShiftNow: boolean;
  hasExceptionToday: boolean;
  morningStart: string;
  morningEnd: string;
  eveningStart: string;
  eveningEnd: string;
  applySaturdays: boolean;
}

export const MANAGUA_TZ = "America/Managua";

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function oppositeShift(shift: WorkShift): WorkShift {
  return shift === "morning" ? "evening" : "morning";
}

export function shiftLabel(shift: WorkShift): string {
  return shift === "morning" ? "matutino" : "vespertino";
}

export function shiftLabelCap(shift: WorkShift): string {
  return shift === "morning" ? "Matutino" : "Vespertino";
}

export function overlapKindLabel(kind: OverlapEventKind): string {
  switch (kind) {
    case "check_in":
      return "Entrada";
    case "edit_routine":
      return "Editó rutina";
    case "edit_goal":
      return "Editó meta";
    case "edit_measurement":
      return "Registró medida";
  }
}

/** Recorta `'06:00:00'` o `'06:00'` a `'06:00'`. */
export function normalizeTimeHHMM(raw: string | null | undefined, fallback: string): string {
  const value = String(raw ?? "").trim();
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
  return match ? `${match[1]}:${match[2]}` : fallback;
}

export function timeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function formatTime12h(hhmm: string): string {
  const mins = timeToMinutes(normalizeTimeHHMM(hhmm, "00:00"));
  if (mins === null) return hhmm;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 < 12 ? "a. m." : "p. m.";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatShiftRange(settings: TrainerShiftSettings, shift: WorkShift): string {
  const start = shift === "morning" ? settings.morningStart : settings.eveningStart;
  const end = shift === "morning" ? settings.morningEnd : settings.eveningEnd;
  return `${formatTime12h(start)} – ${formatTime12h(end)}`;
}

export function validateShiftSettings(
  input: Partial<TrainerShiftSettings>,
): { ok: true; value: TrainerShiftSettings } | { ok: false; message: string } {
  const morningStart = normalizeTimeHHMM(input.morningStart, "");
  const morningEnd = normalizeTimeHHMM(input.morningEnd, "");
  const eveningStart = normalizeTimeHHMM(input.eveningStart, "");
  const eveningEnd = normalizeTimeHHMM(input.eveningEnd, "");
  const applySaturdays = input.applySaturdays === true;

  const ms = timeToMinutes(morningStart);
  const me = timeToMinutes(morningEnd);
  const es = timeToMinutes(eveningStart);
  const ee = timeToMinutes(eveningEnd);

  if (ms === null || me === null || es === null || ee === null) {
    return { ok: false, message: "Ingresá horarios válidos en formato HH:MM." };
  }
  if (ms >= me) {
    return { ok: false, message: "El turno matutino debe terminar después de iniciar." };
  }
  if (es >= ee) {
    return { ok: false, message: "El turno vespertino debe terminar después de iniciar." };
  }
  if (me > es) {
    return {
      ok: false,
      message: "Los turnos no pueden traslaparse: la tarde debe iniciar cuando termina la mañana o después.",
    };
  }
  return {
    ok: true,
    value: { morningStart, morningEnd, eveningStart, eveningEnd, applySaturdays },
  };
}

export function rowToShiftSettings(
  row: Record<string, unknown> | null | undefined,
): TrainerShiftSettings {
  if (!row) return { ...DEFAULT_TRAINER_SHIFT_SETTINGS };
  return {
    morningStart: normalizeTimeHHMM(
      String(row.morning_start ?? ""),
      DEFAULT_TRAINER_SHIFT_SETTINGS.morningStart,
    ),
    morningEnd: normalizeTimeHHMM(
      String(row.morning_end ?? ""),
      DEFAULT_TRAINER_SHIFT_SETTINGS.morningEnd,
    ),
    eveningStart: normalizeTimeHHMM(
      String(row.evening_start ?? ""),
      DEFAULT_TRAINER_SHIFT_SETTINGS.eveningStart,
    ),
    eveningEnd: normalizeTimeHHMM(
      String(row.evening_end ?? ""),
      DEFAULT_TRAINER_SHIFT_SETTINGS.eveningEnd,
    ),
    applySaturdays: row.apply_saturdays === true,
  };
}

export interface ManaguaDateParts {
  localDay: string;
  localTime: string;
  minutes: number;
  isoWeekday: number; // 1 = lunes .. 7 = domingo
}

export function getManaguaDateParts(date: Date = new Date()): ManaguaDateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MANAGUA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(date);

  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const rawHour = Number.parseInt(pick("hour"), 10);
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;
  const rawMinute = Number.parseInt(pick("minute"), 10);
  const minute = Number.isFinite(rawMinute) ? rawMinute : 0;
  const isoWeekday = WEEKDAY_MAP[pick("weekday")] ?? 1;

  return {
    localDay: `${year}-${month}-${day}`,
    localTime: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutes: hour * 60 + minute,
    isoWeekday,
  };
}

/** Clasifica un instante en el turno correspondiente, o `null` si no aplica la regla. */
export function classifyMomentShift(
  date: Date,
  settings: TrainerShiftSettings,
): WorkShift | null {
  const { minutes, isoWeekday } = getManaguaDateParts(date);
  if (isoWeekday === 7) return null;
  if (isoWeekday === 6 && !settings.applySaturdays) return null;

  const ms = timeToMinutes(settings.morningStart);
  const me = timeToMinutes(settings.morningEnd);
  const es = timeToMinutes(settings.eveningStart);
  const ee = timeToMinutes(settings.eveningEnd);
  if (ms === null || me === null || es === null || ee === null) return null;

  if (minutes >= ms && minutes < me) return "morning";
  if (minutes >= es && minutes < ee) return "evening";
  return null;
}

export function isShiftConflictLikely(
  pattern: ClientVisitPattern | null | undefined,
  trainerShift: WorkShift,
): { sameShift: number; total: number; likely: boolean } {
  if (!pattern || pattern.totalClassified < 3) {
    return { sameShift: 0, total: pattern?.totalClassified ?? 0, likely: false };
  }
  const sameShift = trainerShift === "morning" ? pattern.morning : pattern.evening;
  return {
    sameShift,
    total: pattern.totalClassified,
    likely: sameShift / pattern.totalClassified >= 0.6,
  };
}

export function evaluateThermometerStatus(
  sameShiftVisits: number,
  oppositeShiftVisits: number,
  editsDuringShift: number,
): "normal" | "revisar" {
  const total = sameShiftVisits + oppositeShiftVisits;
  if (editsDuringShift >= 3) return "revisar";
  if (sameShiftVisits >= 4) return "revisar";
  if (total >= 3 && sameShiftVisits > oppositeShiftVisits) return "revisar";
  return "normal";
}

export const NEEDS_MEASUREMENT_DAYS = 30;

/** Diferencia entera en días entre `fromIso` y `toIso` (YYYY-MM-DD). */
export function daysSinceDate(
  fromIso: string | null | undefined,
  toIso: string,
): number | null {
  if (!fromIso || !/^\d{4}-\d{2}-\d{2}$/.test(fromIso)) return null;
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  return Math.max(0, Math.floor((toMs - fromMs) / 86_400_000));
}

export function needsMeasurementFollowUp(
  lastMeasuredOn: string | null | undefined,
  todayIso: string,
): boolean {
  const days = daysSinceDate(lastMeasuredOn, todayIso);
  return days === null || days >= NEEDS_MEASUREMENT_DAYS;
}

export function formatMeasuredAgo(
  lastMeasuredOn: string | null | undefined,
  todayIso: string,
): string {
  const days = daysSinceDate(lastMeasuredOn, todayIso);
  if (days === null) return "Sin medir todavía";
  if (days === 0) return "Medido hoy";
  if (days === 1) return "Medido ayer";
  if (days >= NEEDS_MEASUREMENT_DAYS) return `Sin medir hace ${days} días`;
  return `Medido hace ${days} días`;
}

export function emptyShiftControlData(now: Date = new Date()): TrainerShiftControlData {
  const { localDay } = getManaguaDateParts(now);
  const monthLabel = new Intl.DateTimeFormat("es-NI", {
    timeZone: MANAGUA_TZ,
    month: "long",
    year: "numeric",
  }).format(now);
  return {
    settings: { ...DEFAULT_TRAINER_SHIFT_SETTINGS },
    exceptions: [],
    events: [],
    thermometer: [],
    floorActivity: [],
    clientPatterns30d: {},
    monthLabel,
    todayLocal: localDay,
  };
}
