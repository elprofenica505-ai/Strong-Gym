/**
 * Utilidades puras de horario y saludo en hora de Managua (America/Managua)
 * para la pantalla de inicio de turno y el mostrador del rol Cajero.
 */

export const GYM_TIMEZONE = "America/Managua";

export interface ManaguaClockParts {
  hour24: number;
  timeShort: string;
  timeDigits: string;
  dayPeriod: string;
  dateLabel: string;
  shiftLabel: string;
  greeting: string;
}

const HOUR_24_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: GYM_TIMEZONE,
  hour: "2-digit",
  hour12: false,
});

const SHORT_ES = new Intl.DateTimeFormat("es-NI", {
  timeZone: GYM_TIMEZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const SHORT_EN = new Intl.DateTimeFormat("en-US", {
  timeZone: GYM_TIMEZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const FULL_PARTS_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: GYM_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

const DATE_ES = new Intl.DateTimeFormat("es-NI", {
  timeZone: GYM_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

const DATE_EN = new Intl.DateTimeFormat("en-US", {
  timeZone: GYM_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

export function getManaguaHour24(date: Date = new Date()): number {
  const raw = Number(HOUR_24_FMT.format(date));
  if (!Number.isFinite(raw)) return 12;
  return raw === 24 ? 0 : raw;
}

export function getManaguaShiftLabel(hour24: number, locale: "es" | "en"): string {
  const es = locale === "es";
  if (hour24 < 12) return es ? "Turno matutino" : "Morning shift";
  if (hour24 < 18) return es ? "Turno vespertino" : "Afternoon shift";
  return es ? "Turno nocturno" : "Evening shift";
}

export function getManaguaGreeting(hour24: number, locale: "es" | "en"): string {
  const es = locale === "es";
  if (hour24 >= 5 && hour24 < 12) return es ? "Buenos días" : "Good morning";
  if (hour24 >= 12 && hour24 < 19) return es ? "Buenas tardes" : "Good afternoon";
  return es ? "Buenas noches" : "Good evening";
}

export function getManaguaClockParts(
  date: Date = new Date(),
  locale: "es" | "en" = "es",
): ManaguaClockParts {
  const hour24 = getManaguaHour24(date);
  const parts = FULL_PARTS_FMT.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const timeDigits = `${pick("hour") || "12"}:${pick("minute") || "00"}:${pick("second") || "00"}`;
  const dayPeriod = (pick("dayPeriod") || "AM").toUpperCase();

  return {
    hour24,
    timeShort: (locale === "en" ? SHORT_EN : SHORT_ES).format(date),
    timeDigits,
    dayPeriod,
    dateLabel: (locale === "en" ? DATE_EN : DATE_ES).format(date),
    shiftLabel: getManaguaShiftLabel(hour24, locale),
    greeting: getManaguaGreeting(hour24, locale),
  };
}

export function formatManaguaTime(
  iso: string | null | undefined,
  locale: "es" | "en" = "es",
): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return (locale === "en" ? SHORT_EN : SHORT_ES).format(parsed);
}

export function firstCashierName(fullName: string | null | undefined): string {
  const cleaned = (fullName ?? "").trim();
  if (!cleaned) return "";
  return cleaned.split(/\s+/)[0] ?? "";
}
