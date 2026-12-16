import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CircleDollarSign,
  ClipboardList,
  Inbox,
  MessageSquare,
  Users,
  Wallet,
} from "lucide-react";
import { formatMoney } from "@/lib/finance/format-money";
import type { CashSummary, MonthlyPnlRow } from "@/lib/data/queries";
import { cn } from "@/lib/utils";

type Icon = LucideIcon;

type Tone = "red" | "green" | "amber" | "violet";

const toneStyles: Record<Tone, { icon: string; line: string; bar: string }> = {
  red: { icon: "bg-brand/10 text-brand-300", line: "bg-brand", bar: "from-brand to-brand-300" },
  green: { icon: "bg-ok/10 text-ok", line: "bg-ok", bar: "from-ok to-emerald-300" },
  amber: { icon: "bg-alert/10 text-alert", line: "bg-alert", bar: "from-alert to-amber-200" },
  violet: { icon: "bg-violet-400/10 text-violet-300", line: "bg-violet-400", bar: "from-violet-500 to-violet-300" },
};

export function OverviewMetric({
  label,
  value,
  note,
  icon: IconComponent,
  tone = "red",
  href,
}: {
  label: string;
  value: string;
  note: string;
  icon: Icon;
  tone?: Tone;
  href?: string;
}) {
  const content = (
    <div className="group relative h-full overflow-hidden rounded-2xl border border-line bg-card p-4 transition duration-200 hover:-translate-y-0.5 hover:border-line/80 hover:bg-card-2 sm:p-5">
      <div className={cn("absolute inset-x-0 top-0 h-0.5 opacity-80", toneStyles[tone].line)} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.68rem] font-semibold tracking-[0.13em] text-fog uppercase">{label}</p>
          <p className="mt-3 truncate font-display text-[1.75rem] leading-none tracking-wide text-ink tabular-nums sm:text-[2rem]">{value}</p>
          <p className="mt-2 text-[0.72rem] leading-relaxed text-mist">{note}</p>
        </div>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", toneStyles[tone].icon)}>
          <IconComponent className="size-[1.1rem]" aria-hidden="true" />
        </span>
      </div>
      {href ? <ArrowRight className="absolute bottom-4 right-4 size-4 text-fog opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" /> : null}
    </div>
  );
  return href ? <Link href={href} className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{content}</Link> : content;
}

function previousMonthKey(monthKey: string) {
  const date = new Date(`${monthKey}-01T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

function monthLabel(value: string) {
  const date = new Date(`${value.slice(0, 7)}-01T12:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value.slice(0, 7)
    : new Intl.DateTimeFormat("es-NI", { month: "short", timeZone: "UTC" }).format(date).replace(".", "");
}

function deltaLabel(current: number, previous: number | undefined) {
  if (previous === undefined) return "Sin periodo anterior comparable";
  if (previous === 0) return current === 0 ? "Igual que el periodo anterior" : "Sin base anterior";
  const change = ((current - previous) / Math.abs(previous)) * 100;
  const rounded = Math.round(Math.abs(change));
  return `${change > 0 ? "↑" : change < 0 ? "↓" : "→"} ${rounded}% vs mes anterior`;
}

export function FinanceOverview({
  summary,
  monthlyRows,
  showMonthly,
  monthKey,
}: {
  summary: CashSummary;
  monthlyRows: MonthlyPnlRow[];
  showMonthly: boolean;
  monthKey: string;
}) {
  const current = monthlyRows.find((row) => row.month.slice(0, 7) === monthKey);
  const previous = monthlyRows.find((row) => row.month.slice(0, 7) === previousMonthKey(monthKey));
  const previousValues = previous
    ? [previous.incomeNio, previous.expenseNio, previous.netNio]
    : [undefined, undefined, undefined];
  const metricItems = showMonthly
    ? [
        { label: "Ingresos registrados", value: summary.incomeMonth, previous: previousValues[0], tone: "red" as const, icon: ArrowUpRight },
        { label: "Egresos registrados", value: summary.expenseMonth, previous: previousValues[1], tone: "amber" as const, icon: ArrowDownRight },
        { label: "Resultado registrado", value: summary.netMonth, previous: previousValues[2], tone: summary.netMonth >= 0 ? "green" as const : "amber" as const, icon: CircleDollarSign },
      ]
    : [
        { label: "Ingresos de hoy", value: summary.incomeToday, previous: undefined, tone: "green" as const, icon: CircleDollarSign },
      ];

  return (
    <section aria-labelledby="finance-overview-title" className="overflow-hidden rounded-3xl border border-line bg-card">
      <div className="flex flex-col gap-4 border-b border-line bg-gradient-to-r from-brand/[0.11] via-card to-card px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div>
          <p className="text-[0.67rem] font-bold tracking-[0.16em] text-brand-300 uppercase">Pulso financiero</p>
          <h2 id="finance-overview-title" className="mt-1 font-display text-[1.45rem] tracking-wide text-ink">¿Cómo va el dinero?</h2>
          <p className="mt-1 text-xs text-fog">Ingresos y egresos completados que están registrados en el sistema.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-line bg-cloud px-3 py-1.5 text-xs text-mist">
          <span
            className={cn(
              "size-2 rounded-full",
              showMonthly ? (summary.netMonth >= 0 ? "bg-ok" : "bg-alert") : "bg-brand",
            )}
          />
          {showMonthly ? `Mes actual · ${monthLabel(monthKey)}` : "Vista de caja de hoy"}
        </div>
      </div>

      <div className={cn("grid divide-y divide-line sm:divide-y-0", showMonthly ? "sm:grid-cols-3 sm:divide-x" : "sm:grid-cols-1")}>
        {metricItems.map((item) => {
          const IconComponent = item.icon;
          const delta = deltaLabel(item.value, item.previous);
          const improving = item.previous !== undefined && item.value >= item.previous;
          return (
            <div key={item.label} className="flex items-center justify-between gap-4 px-5 py-4 sm:block sm:px-6 sm:py-5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-mist">{item.label}</p>
                <p className="mt-2 font-display text-[1.6rem] leading-none text-ink tabular-nums sm:text-[1.8rem]">{formatMoney(item.value, "NIO", { compact: true })}</p>
                <p className={cn("mt-2 text-[0.68rem]", item.previous === undefined ? "text-fog" : improving ? "text-ok" : "text-alert")}>
                  {showMonthly ? delta : `${summary.txToday} movimiento${summary.txToday === 1 ? "" : "s"} hoy`}
                </p>
              </div>
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", toneStyles[item.tone].icon, "sm:mt-4")}>
                <IconComponent className="size-4" aria-hidden="true" />
              </span>
            </div>
          );
        })}
      </div>

      {showMonthly ? (
        <div className="grid gap-5 border-t border-line px-5 py-5 sm:px-6 lg:grid-cols-[1.4fr_0.6fr] lg:items-center">
          <MonthlyBars rows={monthlyRows} />
          <div className="rounded-2xl border border-line bg-cloud p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-alert/10 text-alert"><Bell className="size-4" aria-hidden="true" /></span>
              <div>
                <p className="text-sm font-semibold text-ink">Lectura rápida</p>
                {current ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-mist">
                    Este mes: <strong className="text-ink">{formatMoney(current.incomeNio, "NIO", { compact: true })}</strong> ingresados y <strong className="text-ink">{formatMoney(current.expenseNio, "NIO", { compact: true })}</strong> egresados. El resultado mostrado no incluye gastos que no se registraron en caja.
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs leading-relaxed text-mist">Aún no hay movimientos mensuales que comparar. Registra ingresos y egresos para ver aquí la tendencia.</p>
                )}
              </div>
            </div>
            <p className="mt-4 border-t border-line pt-3 text-[0.68rem] leading-relaxed text-fog">No se separan ventas por canal presencial o web; el resumen no atribuye ingresos a un canal sin un registro que lo confirme.</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function MonthlyBars({ rows }: { rows: MonthlyPnlRow[] }) {
  const sorted = [...rows].sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
  if (sorted.length === 0) {
    return <p className="rounded-xl border border-dashed border-line px-4 py-5 text-sm text-fog">Sin movimientos suficientes para mostrar tendencia.</p>;
  }
  const max = Math.max(1, ...sorted.flatMap((row) => [row.incomeNio, row.expenseNio]));
  return (
    <div aria-label="Comparación mensual de ingresos y egresos">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink">Tendencia · últimos {sorted.length} meses</p>
        <div className="flex gap-3 text-[0.68rem] text-mist">
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-brand" />Ingresos</span>
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-alert" />Egresos</span>
        </div>
      </div>
      <div className="space-y-3">
        {sorted.map((row) => (
          <div key={row.month} className="grid grid-cols-[2.4rem_minmax(0,1fr)] items-center gap-3" aria-label={`${monthLabel(row.month)}: ingresos ${formatMoney(row.incomeNio, "NIO")}, egresos ${formatMoney(row.expenseNio, "NIO")}`}>
            <span className="text-[0.7rem] font-semibold capitalize text-fog">{monthLabel(row.month)}</span>
            <div className="space-y-1.5">
              <div className="h-2.5 overflow-hidden rounded-full bg-card-2"><div className="h-full rounded-full bg-gradient-to-r from-brand to-brand-300 transition-[width] duration-500" style={{ width: `${Math.max(0, (row.incomeNio / max) * 100)}%` }} /></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-card-2"><div className="h-full rounded-full bg-gradient-to-r from-alert to-amber-200 transition-[width] duration-500" style={{ width: `${Math.max(0, (row.expenseNio / max) * 100)}%` }} /></div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-between text-[0.65rem] text-fog"><span>Escala común para comparar meses</span><span>{formatMoney(max, "NIO", { compact: true })}</span></div>
    </div>
  );
}

export interface DayActivity {
  label: string;
  bookings: number;
  attended: number;
}

export function WeeklyActivity({ days, scheduledClasses }: { days: DayActivity[]; scheduledClasses: number }) {
  const max = Math.max(1, ...days.map((day) => day.bookings));
  const totalBookings = days.reduce((sum, day) => sum + day.bookings, 0);
  const totalAttended = days.reduce((sum, day) => sum + day.attended, 0);
  return (
    <section className="rounded-3xl border border-line bg-card p-5 sm:p-6" aria-labelledby="weekly-activity-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[0.67rem] font-bold tracking-[0.15em] text-brand-300 uppercase">Movimiento real</p>
          <h2 id="weekly-activity-title" className="mt-1 font-display text-[1.35rem] tracking-wide text-ink">Reservas y asistencia</h2>
        </div>
        <span className="rounded-full border border-line bg-cloud px-3 py-1.5 text-[0.68rem] text-mist">{scheduledClasses} clases programadas</span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-cloud p-3.5">
          <p className="text-[0.68rem] text-fog">Reservas esta semana</p>
          <p className="mt-1 font-display text-2xl text-ink tabular-nums">{totalBookings}</p>
        </div>
        <div className="rounded-2xl bg-cloud p-3.5">
          <p className="text-[0.68rem] text-fog">Asistencias marcadas</p>
          <p className="mt-1 font-display text-2xl text-ink tabular-nums">{totalAttended}</p>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        {days.map((day) => (
          <div key={day.label} className="grid grid-cols-[2rem_minmax(0,1fr)_2.5rem] items-center gap-3" aria-label={`${day.label}: ${day.bookings} reservas, ${day.attended} asistencias`}>
            <span className="text-xs font-medium text-mist">{day.label}</span>
            <div className="space-y-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-card-2"><div className="h-full rounded-full bg-gradient-to-r from-brand to-brand-300" style={{ width: `${Math.max(day.bookings === 0 ? 0 : 4, (day.bookings / max) * 100)}%` }} /></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-card-2"><div className="h-full rounded-full bg-ok" style={{ width: `${Math.max(day.attended === 0 ? 0 : 4, (day.attended / max) * 100)}%` }} /></div>
            </div>
            <span className="text-right text-xs font-semibold text-ink tabular-nums">{day.bookings}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-3 text-[0.67rem] text-mist">
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-brand" />Reservas no canceladas</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-ok" />Estado “asistió”</span>
      </div>
    </section>
  );
}

export function DigitalActivity({ bookings, messages, unread }: { bookings: number; messages: number; unread: number }) {
  return (
    <section className="rounded-3xl border border-line bg-gradient-to-br from-card to-card-2 p-5 sm:p-6" aria-labelledby="digital-activity-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.67rem] font-bold tracking-[0.15em] text-violet-300 uppercase">Canal web</p>
          <h2 id="digital-activity-title" className="mt-1 font-display text-[1.35rem] tracking-wide text-ink">Actividad digital</h2>
        </div>
        <span className="grid size-10 place-items-center rounded-xl bg-violet-400/10 text-violet-300"><Inbox className="size-5" aria-hidden="true" /></span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line bg-paper/40 p-4">
          <p className="text-[0.68rem] text-fog">Reservas de clases</p>
          <p className="mt-1 font-display text-3xl text-ink tabular-nums">{bookings}</p>
          <p className="mt-1 text-[0.68rem] text-mist">esta semana</p>
        </div>
        <div className="rounded-2xl border border-line bg-paper/40 p-4">
          <p className="text-[0.68rem] text-fog">Mensajes recibidos</p>
          <p className="mt-1 font-display text-3xl text-ink tabular-nums">{messages}</p>
          <p className={cn("mt-1 text-[0.68rem]", unread ? "text-alert" : "text-mist")}>{unread ? `${unread} sin leer` : "esta semana"}</p>
        </div>
      </div>
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-violet-400/20 bg-violet-400/[0.06] px-3 py-3 text-[0.72rem] leading-relaxed text-mist">
        <MessageSquare className="mt-0.5 size-4 shrink-0 text-violet-300" aria-hidden="true" />
        <p>Esto mide interés web, no ventas. Los ingresos todavía no están separados por canal online y presencial.</p>
      </div>
    </section>
  );
}

export function ActionCenter({
  locale,
  pendingTrainerRequests,
  unreadMessages,
  pendingInvoices,
  openRegister,
}: {
  locale: string;
  pendingTrainerRequests: number | null;
  unreadMessages: number;
  pendingInvoices: number | null;
  openRegister: boolean | null;
}) {
  const tasks = [
    ...(pendingTrainerRequests === null ? [] : [{ title: "Solicitudes de entrenadores", detail: "Revisar accesos", count: pendingTrainerRequests, href: "/panel/administracion/entrenadores", icon: Users, tone: "violet" as const }]),
    { title: "Mensajes del sitio", detail: "Leer consultas nuevas", count: unreadMessages, href: "/panel/operacion", icon: MessageSquare, tone: "red" as const },
    ...(pendingInvoices === null ? [] : [{ title: "Cuentas por cobrar", detail: "Revisar saldos pendientes", count: pendingInvoices, href: "/panel/cuentas", icon: ClipboardList, tone: "amber" as const }]),
  ];
  const openCount = tasks.reduce((sum, task) => sum + task.count, 0);
  const hasPartialData = pendingTrainerRequests === null || pendingInvoices === null || openRegister === null;
  return (
    <section className="rounded-3xl border border-line bg-card p-5 sm:p-6" aria-labelledby="action-center-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.67rem] font-bold tracking-[0.15em] text-brand-300 uppercase">Centro de control</p>
          <h2 id="action-center-title" className="mt-1 font-display text-[1.35rem] tracking-wide text-ink">¿Qué necesita atención?</h2>
        </div>
        <span className={cn("rounded-full px-3 py-1.5 text-[0.68rem] font-semibold", openCount ? "bg-alert/10 text-alert" : "bg-ok/10 text-ok")}>
          {openCount ? `${openCount} pendiente${openCount === 1 ? "" : "s"}` : hasPartialData ? "Datos parciales" : "Todo al día"}
        </span>
      </div>
      <div className="mt-4 space-y-2">
        {tasks.map((task) => {
          const IconComponent = task.icon;
          const tone = toneStyles[task.tone];
          return (
            <Link key={task.title} href={`/${locale}${task.href}`} className="group flex items-center gap-3 rounded-2xl border border-line bg-cloud px-3 py-3 transition hover:border-brand/40 hover:bg-card-2 focus-visible:outline-2 focus-visible:outline-brand">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", tone.icon)}><IconComponent className="size-4" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-ink">{task.title}</span>
                <span className="mt-0.5 block text-[0.68rem] text-fog">{task.detail}</span>
              </span>
              <span className={cn("min-w-7 rounded-full px-2 py-1 text-center text-xs font-bold tabular-nums", task.count ? "bg-alert/10 text-alert" : "bg-card-2 text-mist")}>{task.count}</span>
              <ArrowRight className="size-4 text-fog transition group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden="true" />
            </Link>
          );
        })}
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-cloud px-3 py-3">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", openRegister === null ? "bg-card-2 text-fog" : openRegister ? "bg-alert/10 text-alert" : "bg-ok/10 text-ok")}><Wallet className="size-4" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-ink">Caja</span><span className="mt-0.5 block text-[0.68rem] text-fog">{openRegister === null ? "Estado no disponible" : openRegister ? "Hay una caja abierta" : "Sin caja abierta"}</span></span>
          {openRegister === null ? <span className="text-xs text-fog">—</span> : openRegister ? <span className="size-2 rounded-full bg-alert" /> : <Check className="size-4 text-ok" aria-hidden="true" />}
        </div>
      </div>
      {openCount === 0 ? <p className="mt-3 text-[0.68rem] leading-relaxed text-fog">Pendientes calculados con los datos que el sistema pudo leer.</p> : null}
    </section>
  );
}

export function CashTodayStrip({
  summary,
  showExpenses = true,
}: {
  summary: CashSummary;
  showExpenses?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-line bg-cloud px-4 py-3 text-xs">
      <span className="font-semibold text-ink">Caja hoy</span>
      <span className="text-mist">Entró <strong className="text-ok">{formatMoney(summary.incomeToday, "NIO", { compact: true })}</strong></span>
      {showExpenses ? (
        <>
          <span className="text-mist">Salió <strong className="text-alert">{formatMoney(summary.expenseToday, "NIO", { compact: true })}</strong></span>
          <span className="text-mist">Neto <strong className="text-ink">{formatMoney(summary.netToday, "NIO", { compact: true })}</strong></span>
        </>
      ) : null}
      <span className="ml-auto inline-flex items-center gap-1.5 text-fog"><CalendarDays className="size-3.5" aria-hidden="true" />{summary.txToday} movimiento{summary.txToday === 1 ? "" : "s"}</span>
    </div>
  );
}
