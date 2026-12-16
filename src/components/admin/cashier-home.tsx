import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Lock,
  MessageSquare,
  Package,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
} from "lucide-react";
import { CashierLiveClock } from "@/components/admin/cashier-live-clock";
import type { PanelModule } from "@/lib/admin/modules";
import type { CashSummary, Transaction } from "@/lib/data/queries";
import type { CashierPermissions } from "@/lib/finance/cashier-permissions";
import {
  firstCashierName,
  formatManaguaTime,
} from "@/lib/finance/cashier-shift";
import { formatMoney } from "@/lib/finance/format-money";

export interface CashierSessionItem {
  id: string;
  timeLabel: string;
  className: string;
  room: string;
  bookedCount: number;
  capacity: number;
}

const PERMISSION_LABELS: { key: keyof CashierPermissions; labelEs: string; labelEn: string }[] = [
  { key: "receivables", labelEs: "Cuentas por cobrar", labelEn: "Receivables" },
  { key: "expenses", labelEs: "Egresos", labelEn: "Expenses" },
  { key: "dailyClose", labelEs: "Cierre del día", labelEn: "Daily close" },
  { key: "void", labelEs: "Anular cobros", labelEn: "Void payments" },
  { key: "accountBalances", labelEs: "Saldos de cuentas", labelEn: "Account balances" },
  { key: "monthlyResult", labelEs: "Resultado mensual", labelEn: "Monthly result" },
  { key: "charts", labelEs: "Gráficos", labelEn: "Charts" },
];

/**
 * Mostrador de turno activo para el rol Cajero.
 * Solo se muestra cuando la cajera ya abrió su propio turno. Muestra
 * únicamente los totales y movimientos de ESTE turno (aislado en SQL por
 * `cash_session_id`), accesos rápidos ordenados por flujo de recepción,
 * buscador de clientes, agenda del día y los módulos que administración le
 * haya habilitado. Sin gráficos globales ni totales de otros turnos.
 */
export function CashierHome({
  locale,
  fullName,
  greeting,
  shiftLabel,
  initialTimeLabel,
  dateLabel,
  openedAtLabel,
  permissions,
  finanzasModule,
  summary,
  recentTransactions = [],
  operationError,
  bookingsToday,
  attendedToday,
  todaySessions,
  unreadMessages,
}: {
  locale: "es" | "en";
  fullName: string | null | undefined;
  greeting: string;
  shiftLabel: string;
  initialTimeLabel: string;
  dateLabel: string;
  openedAtLabel: string | null;
  permissions: CashierPermissions;
  finanzasModule: PanelModule | null;
  summary: CashSummary;
  recentTransactions?: Transaction[];
  operationError: string | null;
  bookingsToday: number;
  attendedToday: number;
  todaySessions: CashierSessionItem[];
  unreadMessages: number;
}) {
  const es = locale === "es";
  const firstName = firstCashierName(fullName);
  const openingAmount = Number(summary.openRegister?.openingAmount ?? 0);
  const shiftIncome = Number(summary.incomeToday ?? 0);
  const shiftExpense = permissions.expenses ? Number(summary.expenseToday ?? 0) : 0;
  const shiftCount = Number(summary.txToday ?? 0);

  const visibleTransactions = permissions.expenses
    ? recentTransactions
    : recentTransactions.filter((tx) => tx.direction !== "expense");

  const activePermissions = PERMISSION_LABELS.filter((item) => permissions[item.key]);

  const quickActions = [
    {
      href: `/${locale}/panel/ventas/presencial`,
      title: es ? "Cobrar servicio / pase" : "Charge / day pass",
      hint: es ? "Planes, pases y carrito" : "Plans, passes & cart",
      Icon: CreditCard,
      featured: true,
    },
    {
      href: `/${locale}/panel/ventas/productos`,
      title: es ? "Vender producto" : "Sell product",
      hint: es ? "Agua, proteína y tienda" : "Drinks & store items",
      Icon: ShoppingBag,
      featured: false,
    },
    {
      href: `/${locale}/panel/clientes?intent=checkin`,
      title: es ? "Registrar entrada" : "Check-in member",
      hint: es ? "Control de asistencia" : "Attendance entry",
      Icon: UserCheck,
      featured: false,
    },
    {
      href: `/${locale}/panel/clientes?intent=new`,
      title: es ? "Nuevo cliente" : "New client",
      hint: es ? "Crear ficha rápida" : "Quick registration",
      Icon: UserPlus,
      featured: false,
    },
    {
      href: `/${locale}/panel/ventas/online`,
      title: es ? "Pedidos online" : "Online orders",
      hint: es ? "Verificar y confirmar" : "Review & confirm",
      Icon: ShoppingCart,
      featured: false,
    },
    {
      href: `/${locale}/panel/productos`,
      title: es ? "Productos y stock" : "Products & stock",
      hint: es ? "Precios y existencias" : "Prices & inventory",
      Icon: Package,
      featured: false,
    },
    {
      href: `/${locale}/panel/caja?vista=turno`,
      title: es ? "Cerrar turno / Arqueo" : "Close shift / Count",
      hint: es ? "Contar efectivo y cerrar" : "Count cash & close",
      Icon: Lock,
      featured: false,
    },
    {
      href: `/${locale}/offline`,
      title: es ? "Libreta sin internet" : "Offline notepad",
      hint: es ? "Respaldo de emergencia" : "Emergency backup",
      Icon: WifiOff,
      featured: false,
    },
  ];

  return (
    <div className="container-x space-y-6 py-6 sm:space-y-7 sm:py-8">
      {/* 1) Encabezado de turno activo */}
      <section className="cashier-hero-stage relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#ff2a34] to-transparent shadow-[0_0_20px_rgba(255,42,52,0.9)]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-2/5 overflow-hidden sm:block"
          aria-hidden="true"
        >
          <Image
            src="/images/cashier-dashboard-hero.jpg"
            alt=""
            fill
            sizes="40vw"
            className="cashier-photo-drift object-cover object-center opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0e0e12] via-[#0e0e12]/70 to-transparent" />
        </div>
        <div
          className="cashier-orb pointer-events-none absolute -top-16 -left-12 size-64 rounded-full bg-brand/22 blur-[96px]"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-emerald-200">
                <span
                  className="size-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]"
                  aria-hidden="true"
                />
                {es ? "Turno abierto" : "Shift open"}
              </span>
              <span className="rounded-full border border-brand-300/30 bg-brand/15 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-white/90">
                {shiftLabel}
              </span>
              <span className="rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-[0.7rem] font-semibold text-white/80">
                {es ? "Cajero" : "Cashier"}
              </span>
              {openedAtLabel ? (
                <span className="text-xs font-medium text-white/65">
                  {es ? `Desde las ${openedAtLabel}` : `Since ${openedAtLabel}`}
                </span>
              ) : null}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-300">
                {es ? "Mostrador de turno" : "Shift desk"}
              </p>
              <h1 className="display-xl mt-1 text-[1.75rem] font-black leading-tight tracking-tight text-white sm:text-[2.35rem]">
                {firstName ? (
                  <>
                    ¡{greeting},{" "}
                    <span className="cashier-neon-accent">{firstName}!</span>
                  </>
                ) : (
                  <>¡{greeting}!</>
                )}
              </h1>
            </div>

            <CashierLiveClock
              initialTime={initialTimeLabel}
              dateLabel={dateLabel}
              locale={locale}
              variant="compact"
            />
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col lg:min-w-[15rem]">
            <Link
              href={`/${locale}/panel/ventas/presencial`}
              className="cashier-btn-neon inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-black uppercase tracking-[0.06em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              <CreditCard className="size-4" aria-hidden="true" />
              <span>{es ? "Cobrar ahora" : "Charge now"}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href={`/${locale}/panel/caja?vista=turno`}
              className="cashier-glass-panel inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-white/90 transition hover:border-brand-300/60 hover:text-white"
            >
              <Lock className="size-3.5 text-brand-300" aria-hidden="true" />
              <span>{es ? "Cerrar turno / Arqueo" : "Close shift"}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2) Totales exclusivos de ESTE turno */}
      <section aria-label={es ? "Resumen de este turno" : "This shift summary"}>
        <div
          className={`grid gap-3.5 sm:gap-4 ${
            permissions.expenses
              ? "grid-cols-2 lg:grid-cols-4"
              : "grid-cols-1 sm:grid-cols-3"
          }`}
        >
          <div className="cashier-card-flagship rounded-2xl p-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-brand-300">
              {es ? "Cobrado en este turno" : "Collected this shift"}
            </p>
            <p className="mt-2 text-2xl font-black text-white tabular-nums sm:text-3xl">
              {formatMoney(shiftIncome)}
            </p>
            <p className="mt-1 text-xs text-white/60">
              {es ? "Sólo ingresos de tu turno actual" : "Only your active shift"}
            </p>
          </div>

          <div className="cashier-card rounded-2xl p-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-white/65">
              {es ? "Movimientos del turno" : "Shift movements"}
            </p>
            <p className="mt-2 text-2xl font-black text-white tabular-nums sm:text-3xl">
              {shiftCount}
            </p>
            <p className="mt-1 text-xs text-white/60">
              {shiftCount === 1
                ? es
                  ? "1 registro guardado"
                  : "1 saved record"
                : es
                  ? `${shiftCount} registros guardados`
                  : `${shiftCount} saved records`}
            </p>
          </div>

          <div className="cashier-card rounded-2xl p-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-white/65">
              {es ? "Fondo inicial" : "Opening float"}
            </p>
            <p className="mt-2 text-2xl font-black text-white tabular-nums sm:text-3xl">
              {formatMoney(openingAmount)}
            </p>
            <p className="mt-1 text-xs text-white/60">
              {es ? "Efectivo con el que abriste" : "Starting cash in drawer"}
            </p>
          </div>

          {permissions.expenses ? (
            <div className="cashier-card rounded-2xl p-5">
              <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-white/65">
                {es ? "Egresos del turno" : "Shift expenses"}
              </p>
              <p className="mt-2 text-2xl font-black text-white tabular-nums sm:text-3xl">
                {formatMoney(shiftExpense)}
              </p>
              <p className="mt-1 text-xs text-white/60">
                {es ? "Salidas de este turno" : "Outflows this shift"}
              </p>
            </div>
          ) : null}
        </div>
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-fog">
          <ShieldCheck className="size-3.5 shrink-0 text-brand-300" aria-hidden="true" />
          <span>
            {es
              ? "Este panel está aislado a tu turno actual. Si la sesión se cierra por inactividad, tu turno permanece abierto hasta que lo cerrés manualmente."
              : "Scoped strictly to your active shift. Auto-logout never closes an open shift."}
          </span>
        </p>
      </section>

      {/* 3) Buscador rápido de clientes + accesos directos */}
      <section className="space-y-4">
        <form
          action={`/${locale}/panel/clientes`}
          method="get"
          className="cashier-card flex items-center gap-2 rounded-2xl p-2 pl-4"
        >
          <Search className="size-4 shrink-0 text-brand-300" aria-hidden="true" />
          <input
            type="search"
            name="q"
            maxLength={80}
            aria-label={es ? "Buscar cliente por nombre o teléfono" : "Search client"}
            placeholder={
              es
                ? "Buscar cliente por nombre o teléfono para cobrar o dar entrada…"
                : "Search client by name or phone…"
            }
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder:text-fog focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-xl border border-brand-300/40 bg-brand/20 px-4 text-xs font-extrabold uppercase tracking-[0.08em] text-white transition hover:bg-brand hover:border-brand"
          >
            {es ? "Buscar" : "Search"}
          </button>
        </form>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {quickActions.map(({ href, title, hint, Icon, featured }) => (
            <Link
              key={href}
              href={href}
              className={`cashier-tile group flex flex-col justify-between gap-3 rounded-2xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 ${
                featured ? "border-brand-300/40 bg-brand/10" : ""
              }`}
            >
              <span
                className={`grid size-10 place-items-center rounded-xl border ${
                  featured
                    ? "border-brand-300/50 bg-brand text-white shadow-[0_0_18px_rgba(255,42,52,0.55)]"
                    : "border-white/12 bg-white/5 text-brand-300 group-hover:border-brand-300/45 group-hover:text-white"
                }`}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold leading-snug text-white">{title}</p>
                <p className="mt-0.5 text-[0.72rem] text-fog">{hint}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4) Movimientos de este turno + Agenda de hoy */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Lista de movimientos aislados a este turno */}
        <section className="cashier-card rounded-3xl p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
                <Receipt className="size-4 text-brand-300" aria-hidden="true" />
                <span>{es ? "Movimientos de este turno" : "This shift's movements"}</span>
              </h2>
              <p className="mt-0.5 text-xs text-fog">
                {es
                  ? "No se muestran cobros de turnos anteriores ni de otra cajera."
                  : "No sales from previous shifts or other cashiers are shown."}
              </p>
            </div>
            <Link
              href={`/${locale}/panel/caja?vista=movimientos`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-white/85 transition hover:border-brand-300/50 hover:text-white"
            >
              <span>{es ? "Ver detalle" : "View all"}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          {visibleTransactions.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-white/15 bg-black/30 px-5 py-10 text-center">
              <CheckCircle2
                className="mx-auto size-8 text-brand-300/75"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-white">
                {es
                  ? "Aún no hay movimientos en este turno"
                  : "No movements in this shift yet"}
              </p>
              <p className="mt-1 text-xs text-fog">
                {es
                  ? "Cada pase, mensualidad o producto que cobrés aparecerá aquí al instante."
                  : "Every pass, membership or product sale will appear right here."}
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {visibleTransactions.slice(0, 12).map((tx) => {
                const isExpense = tx.direction === "expense";
                const time = formatManaguaTime(tx.occurredAt, locale);
                const person = tx.memberName || null;
                return (
                  <li
                    key={tx.id}
                    className="cashier-row flex items-center justify-between gap-3 rounded-xl px-3.5 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-lg border ${
                          isExpense
                            ? "border-brand-300/35 bg-brand/15 text-brand-300"
                            : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                        }`}
                      >
                        {isExpense ? (
                          <ArrowUpRight className="size-4" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="size-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {tx.concept || (es ? "Movimiento" : "Movement")}
                        </p>
                        <p className="truncate text-xs text-fog">
                          {[person, time].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-extrabold tabular-nums ${
                        isExpense ? "text-brand-300" : "text-white"
                      }`}
                    >
                      {isExpense ? "−" : "+"}
                      {formatMoney(tx.amount, tx.currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Columna derecha: Agenda de hoy + módulos delegados */}
        <div className="space-y-6 lg:col-span-5">
          <section className="cashier-card rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
                <Calendar className="size-4 text-brand-300" aria-hidden="true" />
                <span>{es ? "Agenda de hoy" : "Today's schedule"}</span>
              </h2>
              <Link
                href={`/${locale}/panel/operacion?tab=classes`}
                className="text-xs font-semibold text-brand-300 hover:underline"
              >
                {es ? "Ver clases" : "Classes"}
              </Link>
            </div>

            {operationError ? (
              <p className="mt-3 rounded-xl border border-white/12 bg-black/30 px-3.5 py-2.5 text-xs text-fog">
                {es
                  ? "No pudimos cargar las clases de hoy en este momento."
                  : "Could not load today's classes right now."}
              </p>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-3">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-fog">
                      {es ? "Reservas hoy" : "Bookings today"}
                    </p>
                    <p className="mt-1 flex items-baseline gap-1.5 text-lg font-extrabold text-white tabular-nums">
                      <span>{bookingsToday}</span>
                      <span className="text-xs font-normal text-fog">
                        ({attendedToday} {es ? "asistieron" : "attended"})
                      </span>
                    </p>
                  </div>
                  <Link
                    href={`/${locale}/panel/operacion?tab=messages`}
                    className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-3 transition hover:border-brand-300/40"
                  >
                    <p className="flex items-center gap-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-fog">
                      <MessageSquare className="size-3 text-brand-300" aria-hidden="true" />
                      <span>{es ? "Mensajes" : "Messages"}</span>
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-white tabular-nums">
                      {unreadMessages}{" "}
                      <span className="text-xs font-normal text-fog">
                        {es ? "sin leer" : "unread"}
                      </span>
                    </p>
                  </Link>
                </div>

                {todaySessions.length > 0 ? (
                  <ul className="mt-3.5 space-y-2">
                    {todaySessions.map((session) => (
                      <li
                        key={session.id}
                        className="cashier-row flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-white">{session.className}</p>
                          <p className="text-fog">
                            {session.timeLabel} · {session.room}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 font-semibold text-white/85 tabular-nums">
                          {session.bookedCount}/{session.capacity}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3.5 text-xs text-fog">
                    {es
                      ? "No hay más clases programadas hoy."
                      : "No more classes scheduled today."}
                  </p>
                )}
              </>
            )}
          </section>

          {/* Módulos extra habilitados por administración + libreta */}
          <section className="cashier-card rounded-3xl p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
              <ClipboardList className="size-4 text-brand-300" aria-hidden="true" />
              <span>{es ? "Accesos y respaldo" : "Tools & backup"}</span>
            </h2>
            <div className="mt-3.5 space-y-2">
              <Link
                href={`/${locale}/panel/clientes`}
                className="cashier-row flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white"
              >
                <span className="flex items-center gap-2">
                  <Users className="size-4 text-brand-300" aria-hidden="true" />
                  <span>{es ? "Directorio de clientes" : "Client directory"}</span>
                </span>
                <ArrowRight className="size-3.5 text-fog" aria-hidden="true" />
              </Link>
              <Link
                href={`/${locale}/panel/contingencia`}
                className="cashier-row flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white"
              >
                <span className="flex items-center gap-2">
                  <WifiOff className="size-4 text-brand-300" aria-hidden="true" />
                  <span>{es ? "Revisar libreta de emergencia" : "Emergency notepad log"}</span>
                </span>
                <ArrowRight className="size-3.5 text-fog" aria-hidden="true" />
              </Link>
              {finanzasModule ? (
                <>
                  <Link
                    href={`/${locale}${finanzasModule.href}`}
                    className="cashier-row flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white"
                  >
                    <span className="flex items-center gap-2">
                      <Wallet className="size-4 text-brand-300" aria-hidden="true" />
                      <span>{finanzasModule.label}</span>
                    </span>
                    <ArrowRight className="size-3.5 text-fog" aria-hidden="true" />
                  </Link>
                  {finanzasModule.children.map((child) => (
                    <Link
                      key={child.id}
                      href={`/${locale}${child.href}`}
                      className="cashier-row flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-semibold text-white/85 pl-9"
                    >
                      <span>{child.label}</span>
                      <ArrowRight className="size-3 text-fog" aria-hidden="true" />
                    </Link>
                  ))}
                </>
              ) : null}
            </div>

            {activePermissions.length > 0 ? (
              <div className="mt-4 border-t border-white/10 pt-3.5">
                <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-fog">
                  {es ? "Permisos habilitados" : "Enabled permissions"}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activePermissions.map((item) => (
                    <span
                      key={item.key}
                      className="rounded-full border border-brand-300/30 bg-brand/12 px-2.5 py-0.5 text-[0.68rem] font-semibold text-white/85"
                    >
                      {es ? item.labelEs : item.labelEn}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
