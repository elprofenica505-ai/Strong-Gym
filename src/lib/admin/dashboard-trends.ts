import type { DailyCashRow, MonthlyPnlRow } from "@/lib/data/queries";

export type TrendPeriodId = "day" | "week" | "month";

export interface FinanceTrendPoint {
  key: string;
  label: string;
  detail: string;
  income: number;
  expense: number;
}

export interface ActivityTrendPoint {
  key: string;
  label: string;
  detail: string;
  reservations: number;
  attended: number;
  messages: number;
}

export interface TrendPeriod<T> {
  id: TrendPeriodId;
  label: string;
  points: T[];
}

function dateFromKey(key: string) {
  return new Date(`${key}T12:00:00.000Z`);
}

function keyFromDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(key: string, amount: number) {
  const date = dateFromKey(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return keyFromDate(date);
}

function monthKeyFromDate(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function addMonths(key: string, amount: number) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + amount, 1, 12));
  return monthKeyFromDate(date);
}

function mondayKey(key: string) {
  const weekday = dateFromKey(key).getUTCDay();
  return addDays(key, -((weekday + 6) % 7));
}

function dayLabel(key: string) {
  const date = dateFromKey(key);
  return new Intl.DateTimeFormat("es-NI", { day: "2-digit", month: "short", timeZone: "UTC" })
    .format(date)
    .replace(".", "");
}

function monthLabel(key: string) {
  const date = dateFromKey(`${key}-01`);
  return new Intl.DateTimeFormat("es-NI", { month: "short", timeZone: "UTC" })
    .format(date)
    .replace(".", "");
}

function monthDetail(key: string) {
  const date = dateFromKey(`${key}-01`);
  return new Intl.DateTimeFormat("es-NI", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function sumDaily(rows: Map<string, DailyCashRow>, start: string, days: number) {
  let income = 0;
  let expense = 0;
  for (let offset = 0; offset < days; offset++) {
    const row = rows.get(addDays(start, offset));
    if (row) {
      income += row.incomeNio;
      expense += row.expenseNio;
    }
  }
  return { income, expense };
}

function safeCount(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function instantDayKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Managua",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function buildFinanceTrendPeriods(
  dailyRows: DailyCashRow[],
  monthlyRows: MonthlyPnlRow[],
  todayKey: string,
): TrendPeriod<FinanceTrendPoint>[] {
  const daily = new Map<string, DailyCashRow>();
  for (const row of dailyRows) {
    const key = String(row.day).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) daily.set(key, row);
  }

  const dayStart = addDays(todayKey, -13);
  const dayPoints = Array.from({ length: 14 }, (_, index) => {
    const key = addDays(dayStart, index);
    const row = daily.get(key);
    return {
      key,
      label: key.slice(8, 10),
      detail: dayLabel(key),
      income: safeCount(row?.incomeNio ?? 0),
      expense: safeCount(row?.expenseNio ?? 0),
    };
  });

  const thisWeekStart = mondayKey(todayKey);
  const firstWeekStart = addDays(thisWeekStart, -11 * 7);
  const weekPoints = Array.from({ length: 12 }, (_, index) => {
    const key = addDays(firstWeekStart, index * 7);
    const endKey = addDays(key, 6);
    const total = sumDaily(daily, key, 7);
    return {
      key,
      label: dayLabel(key),
      detail: `${dayLabel(key)} – ${dayLabel(endKey)}`,
      income: safeCount(total.income),
      expense: safeCount(total.expense),
    };
  });

  const monthly = new Map(monthlyRows.map((row) => [row.month.slice(0, 7), row]));
  const currentMonth = todayKey.slice(0, 7);
  const firstMonth = addMonths(currentMonth, -5);
  const monthPoints = Array.from({ length: 6 }, (_, index) => {
    const key = addMonths(firstMonth, index);
    const row = monthly.get(key);
    return {
      key,
      label: monthLabel(key),
      detail: monthDetail(key),
      income: safeCount(row?.incomeNio ?? 0),
      expense: safeCount(row?.expenseNio ?? 0),
    };
  });

  return [
    { id: "day", label: "Día · 14 días", points: dayPoints },
    { id: "week", label: "Semana · 12 semanas", points: weekPoints },
    { id: "month", label: "Mes · 6 meses", points: monthPoints },
  ];
}

export function buildActivityTrendPeriods(
  bookings: Array<{ startsAt: string; status: string }>,
  messages: Array<{ createdAt: string }>,
  todayKey: string,
): TrendPeriod<ActivityTrendPoint>[] {
  const bookingsByDay = new Map<string, { reservations: number; attended: number }>();
  for (const booking of bookings) {
    if (booking.status === "cancelled") continue;
    const key = instantDayKey(booking.startsAt);
    if (!key || key > todayKey) continue;
    const current = bookingsByDay.get(key) ?? { reservations: 0, attended: 0 };
    current.reservations += 1;
    if (booking.status === "attended") current.attended += 1;
    bookingsByDay.set(key, current);
  }

  const messagesByDay = new Map<string, number>();
  for (const message of messages) {
    const key = instantDayKey(message.createdAt);
    if (!key || key > todayKey) continue;
    messagesByDay.set(key, (messagesByDay.get(key) ?? 0) + 1);
  }

  const toPoint = (key: string, detail: string): ActivityTrendPoint => {
    const booking = bookingsByDay.get(key);
    return {
      key,
      label: key.slice(8, 10),
      detail,
      reservations: booking?.reservations ?? 0,
      attended: booking?.attended ?? 0,
      messages: messagesByDay.get(key) ?? 0,
    };
  };

  const dayStart = addDays(todayKey, -13);
  const dayPoints = Array.from({ length: 14 }, (_, index) => {
    const key = addDays(dayStart, index);
    return toPoint(key, dayLabel(key));
  });

  const thisWeekStart = mondayKey(todayKey);
  const firstWeekStart = addDays(thisWeekStart, -11 * 7);
  const weekPoints = Array.from({ length: 12 }, (_, index) => {
    const key = addDays(firstWeekStart, index * 7);
    const endKey = addDays(key, 6) > todayKey ? todayKey : addDays(key, 6);
    const total = { reservations: 0, attended: 0, messages: 0 };
    for (let offset = 0; offset < 7; offset++) {
      const day = addDays(key, offset);
      if (day > todayKey) break;
      const point = toPoint(day, dayLabel(day));
      total.reservations += point.reservations;
      total.attended += point.attended;
      total.messages += point.messages;
    }
    return {
      ...total,
      key,
      label: dayLabel(key),
      detail: `${dayLabel(key)} – ${dayLabel(endKey)}`,
    };
  });

  const currentMonth = todayKey.slice(0, 7);
  const firstMonth = addMonths(currentMonth, -5);
  const monthPoints = Array.from({ length: 6 }, (_, index) => {
    const key = addMonths(firstMonth, index);
    const total = { reservations: 0, attended: 0, messages: 0 };
    const date = dateFromKey(`${key}-01`);
    const daysInMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
      const day = `${key}-${String(dayNumber).padStart(2, "0")}`;
      if (day > todayKey) break;
      const point = toPoint(day, dayLabel(day));
      total.reservations += point.reservations;
      total.attended += point.attended;
      total.messages += point.messages;
    }
    return { ...total, key, label: monthLabel(key), detail: monthDetail(key) };
  });

  return [
    { id: "day", label: "Día · 14 días", points: dayPoints },
    { id: "week", label: "Semana · 12 semanas", points: weekPoints },
    { id: "month", label: "Mes · 6 meses", points: monthPoints },
  ];
}
