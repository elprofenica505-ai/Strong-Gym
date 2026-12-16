import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  KeyRound,
  LockOpen,
  MessageSquare,
  Package,
  Receipt,
  ScanLine,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
} from "lucide-react";
import { CashierLiveClock } from "@/components/admin/cashier-live-clock";
import { FinanceUnavailable } from "@/components/admin/finance-unavailable";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { LinkPending } from "@/components/ui/link-pending";
import type { Locale } from "@/i18n/config";
import type { PanelModule } from "@/lib/admin/modules";
import { roleLabel } from "@/lib/auth/current-user";
import type { CashSummary } from "@/lib/data/queries";
import type { CashierPermissions } from "@/lib/finance/cashier-permissions";
import { cn } from "@/lib/utils";

export interface CashierTodaySession {
  id: string;
  timeLabel: string;
  className: string;
  room: string;
  bookedCount: number;
  capacity: number;
}

export interface CashierHomeProps {
  locale: Locale;
  fullName: string;
  initialTimeLabel: string;
  dateLabel: string;
  openedAtLabel: string | null;
  permissions: CashierPermissions;
  finanzasModule: PanelModule | null;
  summary: CashSummary | null;
  financeError: { code: string; message: string } | null;
  operationError: string | null;
  bookingsToday: number;
  attendedToday: number;
  todaySessions: CashierTodaySession[];
  unreadMessages: number;
}

function isRegisterOpen(summary: CashSummary | null): boolean | null {
  if (!summary) return null;
  if (summary.sourceModel === "bank_accounts_split") {
    return (summary.openRegisterCount ?? 0) > 0;
  }
  return Boolean(summary.openRegister);
}

/**
 * Consola de recepción del rol Cajero («Mostrador de turno»).
 * Mantiene la estética cinematográfica de Strong Fitness Gym con paleta
 * obsidiana + dorado cepillado y acento carmesí de marca. Muestra únicamente
 * operación diaria (turno, cobros, check-in, agenda y pendientes) y las vistas
 * extra que administración haya habilitado en Personal y roles.
 */
export function CashierHome({
  locale,
  fullName,
  initialTimeLabel,
  dateLabel,
  openedAtLabel,
  permissions,
  finanzasModule,
  summary,
  financeError,
  operationError,
  bookingsToday,
  attendedToday,
  todaySessions,
  unreadMessages,
}: CashierHomeProps) {
  const firstName = fullName.trim().split(/\s+/)[0] || "";
  const registerOpen = isRegisterOpen(summary);
  const label = roleLabel("cashier", locale);
  const txToday = summary?.txToday ?? null;
  const pendingInvoices = summary?.pendingInvoices ?? null;
  const attendancePct =
    bookingsToday > 0 ? Math.min(100, Math.round((attendedToday / bookingsToday) * 100)) : 0;

  const saleFlows = [
    {
      title: "Cliente registrado",
      hint: "Buscar ficha y cobrar",
      href: `/${locale}/panel/clientes?intent=sale`,
      icon: Users,
    },
    {
      title: "Cliente nuevo",
      hint: "Alta rápida y venta",
      href: `/${locale}/panel/clientes?intent=new-sale`,
      icon: UserPlus,
    },
    {
      title: "Solo productos",
      hint: "Bebidas y suplementos",
      href: `/${locale}/panel/ventas/productos`,
      icon: ShoppingBag,
    },
  ];

  const delegatedLinks = finanzasModule
    ? [
        ...finanzasModule.children.map((child) => ({
          id: child.id,
          label: child.label,
          hint:
            child.id === "gastos"
              ? "Registrar y revisar egresos"
              : child.id === "reportes"
                ? "Ver cierre diario permitido"
                : "Lista de saldos por cobrar",
          href: `/${locale}${child.href}`,
          icon:
            child.id === "gastos"
              ? Receipt
              : child.id === "reportes"
                ? ClipboardList
                : Wallet,
        })),
        {
          id: "finanzas",
          label: "Resumen de Finanzas",
          hint: "Panel de vistas habilitadas",
          href: `/${locale}${finanzasModule.href}`,
          icon: Wallet,
        },
      ]
    : [];

  const shiftSubtitle =
    registerOpen === true
      ? openedAtLabel
        ? `Abierto desde las ${openedAtLabel} · listo para cobrar`
        : "Caja en operación · listo para arqueo y cierre"
      : registerOpen === false
        ? "Abrí tu turno antes de registrar el primer cobro"
        : "Abrí Caja para confirmar el estado actual";

  return (
    <div className="container-x min-w-0 space-y-6 py-5 sm:space-y-7 sm:py-7 lg:py-8">
      {/* ---------- 1. Escenario principal del mostrador ---------- */}
      <section
        aria-labelledby="cajero-hero-titulo"
        className="cashier-hero-stage relative isolate overflow-hidden rounded-[1.75rem] p-5 sm:p-7 lg:p-8"
      >
        {/* Trazo superior rojo de marca → dorado de caja */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#d81a22] via-[#f5b942] to-transparent"
          aria-hidden="true"
        />
        <div
          className="cashier-orb pointer-events-none absolute -top-24 -left-20 -z-10 size-72 rounded-full bg-brand/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 -bottom-24 -z-10 size-80 rounded-full bg-[#d81a22]/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-20 [mask-image:radial-gradient(ellipse_80%_75%_at_25%_30%,#000,transparent)]"
          aria-hidden="true"
        />

        <div className="grid items-stretch gap-6 lg:grid-cols-[1.08fr_0.92fr] lg:gap-8">
          {/* Columna izquierda: bienvenida, reloj, CTAs y pulso del turno */}
          <div className="relative z-10 flex min-w-0 flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3 py-1.5 text-[0.65rem] font-bold tracking-[0.15em] text-brand-300 uppercase">
                  <span className="size-1.5 rounded-full bg-[#d81a22] shadow-[0_0_8px_rgba(216,26,34,0.9)]" aria-hidden="true" />
                  Mostrador de turno
                </span>
                <span className="inline-flex items-center rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[0.6875rem] font-semibold text-white">
                  {label}
                </span>
              </div>

              <div className="mt-3">
                <CashierLiveClock
                  initialTime={initialTimeLabel}
                  dateLabel={dateLabel}
                  locale={locale}
                />
              </div>

              <h1
                id="cajero-hero-titulo"
                className="mt-4 max-w-xl text-[2rem] leading-[1.03] font-black tracking-tight text-white sm:text-[2.6rem] lg:text-[3rem]"
              >
                {firstName ? (
                  <>
                    Buen turno,{" "}
                    <span className="cashier-text-gold">{firstName}.</span>
                  </>
                ) : (
                  <>
                    Tu consola de{" "}
                    <span className="cashier-text-gold">recepción.</span>
                  </>
                )}
              </h1>

              <p className="mt-3 max-w-lg text-[0.9rem] leading-relaxed text-mist sm:text-[0.96rem]">
                Cobros, entradas y control de tu caja en una vista limpia, pensada para atender rápido y sin distracciones.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href={`/${locale}/panel/ventas/presencial`}
                  className="cashier-btn-gold group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[0.875rem] font-extrabold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                >
                  <ShoppingCart className="size-4" aria-hidden="true" />
                  Nueva venta
                  <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                  <LinkPending label="Abriendo venta presencial…" />
                </Link>
                <Link
                  href={`/${locale}/panel/clientes?intent=checkin`}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.045] px-5 py-2.5 text-[0.875rem] font-semibold text-white transition duration-200 hover:border-brand/45 hover:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
                >
                  <ScanLine className="size-4 text-brand-300" aria-hidden="true" />
                  Registrar entrada
                  <LinkPending label="Abriendo registro de entrada…" />
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-[0.75rem] text-mist">
              <span className="inline-flex items-center gap-2 font-medium">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    registerOpen === true
                      ? "bg-ok shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                      : registerOpen === false
                        ? "bg-brand shadow-[0_0_10px_rgba(245,185,66,0.85)]"
                        : "bg-fog",
                  )}
                  aria-hidden="true"
                />
                {registerOpen === true
                  ? "Caja en operación"
                  : registerOpen === false
                    ? "Caja pendiente de apertura"
                    : "Estado sin confirmar"}
              </span>
              {fullName ? <span className="text-fog">{fullName}</span> : null}
              {txToday !== null ? (
                <span className="inline-flex items-center gap-1.5 tabular-nums text-mist">
                  <Sparkles className="size-3.5 text-brand-300" aria-hidden="true" />
                  {txToday} movimiento{txToday === 1 ? "" : "s"} hoy
                </span>
              ) : null}
            </div>
          </div>

          {/* Columna derecha: fotografía editorial + consola flotante del turno */}
          <div className="relative aspect-[16/11] min-h-68 overflow-hidden rounded-2xl border border-white/12 bg-night shadow-2xl sm:aspect-[16/9] lg:aspect-auto lg:min-h-[22rem]">
            <Image
              src="/images/cashier-dashboard-hero.jpg"
              alt="Mostrador de recepción de Strong Fitness Gym con iluminación dorada y terminal de punto de venta"
              fill
              priority
              sizes="(min-width: 1024px) 44vw, 100vw"
              className="cashier-photo-drift object-cover object-[68%_45%]"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/35 to-[#09090b]/15"
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#09090b]/45 via-transparent to-transparent"
              aria-hidden="true"
            />

            {/* Emblema real de la marca + etiqueta superior */}
            <div className="absolute inset-x-3.5 top-3.5 flex items-center justify-between gap-2 sm:inset-x-4 sm:top-4">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-night/70 py-1 pr-3 pl-1.5 shadow-lg backdrop-blur-md">
                {/* eslint-disable-next-line @next/next/no-img-element -- emblema estático compartido con el encabezado y la PWA. */}
                <img
                  src="/brand/strong-gym-logo.jpg"
                  alt=""
                  width={24}
                  height={24}
                  aria-hidden="true"
                  className="size-6 rounded-full object-contain"
                />
                <span className="text-[0.65rem] font-bold tracking-[0.12em] text-white uppercase">
                  Strong · Recepción
                </span>
              </span>
              <span className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-night/70 px-3 py-1.5 text-[0.65rem] font-semibold text-white shadow-lg backdrop-blur-md sm:inline-flex">
                <Banknote className="size-3.5 text-brand-300" aria-hidden="true" />
                {registerOpen === true ? "Turno activo" : registerOpen === false ? "En espera" : "Verificar"}
              </span>
            </div>

            {/* Tarjeta de vidrio flotante con el estado del turno */}
            <div className="cashier-glass-panel absolute inset-x-3.5 bottom-3.5 rounded-2xl p-4 sm:inset-x-4 sm:bottom-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[0.65rem] font-bold tracking-[0.15em] uppercase",
                      registerOpen === true
                        ? "text-ok"
                        : registerOpen === false
                          ? "text-brand-300"
                          : "text-fog",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        registerOpen === true
                          ? "animate-pulse bg-ok"
                          : registerOpen === false
                            ? "bg-brand"
                            : "bg-fog",
                      )}
                      aria-hidden="true"
                    />
                    Estado del turno
                  </p>
                  <p className="mt-1 text-[1.125rem] font-extrabold tracking-tight text-white">
                    {registerOpen === true
                      ? "Turno abierto"
                      : registerOpen === false
                        ? "Sin turno abierto"
                        : "Estado no disponible"}
                  </p>
                  <p className="mt-0.5 text-[0.75rem] leading-snug text-mist">
                    {shiftSubtitle}
                  </p>
                </div>
                <span
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-full border",
                    registerOpen === true
                      ? "border-ok/35 bg-ok/15 text-ok"
                      : registerOpen === false
                        ? "border-brand/40 bg-brand/15 text-brand-300"
                        : "border-white/15 bg-white/5 text-fog",
                  )}
                >
                  {registerOpen === true ? (
                    <LockOpen className="size-4.5" aria-hidden="true" />
                  ) : (
                    <KeyRound className="size-4.5" aria-hidden="true" />
                  )}
                </span>
              </div>

              <Link
                href={`/${locale}/panel/caja?vista=turno`}
                className={cn(
                  "group mt-3.5 flex min-h-10 w-full items-center justify-between rounded-xl border px-3.5 py-2 text-[0.8125rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300",
                  registerOpen === true
                    ? "border-ok/30 bg-ok/12 text-ok hover:border-ok/60 hover:bg-ok/20"
                    : registerOpen === false
                      ? "border-brand/40 bg-brand/15 text-brand-300 hover:border-brand hover:bg-brand/25"
                      : "border-white/15 bg-white/5 text-white hover:border-brand/40",
                )}
              >
                <span>
                  {registerOpen === true
                    ? "Ir al arqueo y cerrar turno"
                    : registerOpen === false
                      ? "Abrir turno de caja"
                      : "Abrir Caja para verificar"}
                </span>
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                <LinkPending label="Abriendo Caja…" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {financeError ? (
        <FinanceUnavailable
          locale={locale}
          code={financeError.code}
          message={financeError.message}
        />
      ) : null}

      {/* ---------- 2. Espacio asimétrico de trabajo (POS + Búsqueda rápida) ---------- */}
      <section aria-label="Acciones principales de recepción" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Bloque estrella (7 cols): Punto de venta presencial */}
        <div className="cashier-card-flagship flex min-w-0 flex-col justify-between gap-5 rounded-[1.5rem] p-5 sm:p-6 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[0.65rem] font-bold tracking-[0.16em] text-brand-300 uppercase">
                <CreditCard className="size-3.5" aria-hidden="true" />
                Punto de venta · Mostrador
              </span>
              <span className="rounded-full border border-brand/25 bg-brand/[0.08] px-2.5 py-0.5 text-[0.6875rem] font-semibold text-brand-300">
                Recepción rápida
              </span>
            </div>
            <h2 className="mt-2.5 text-[1.35rem] font-black tracking-tight text-white sm:text-[1.55rem]">
              Cobrar en mostrador
            </h2>
            <p className="mt-1.5 max-w-xl text-[0.84rem] leading-relaxed text-mist">
              Elegí cómo entra la venta: pases del día, renovaciones de plan, productos de vitrina o abonos de socio.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {saleFlows.map((flow) => {
                const Icon = flow.icon;
                return (
                  <Link
                    key={flow.href}
                    href={flow.href}
                    className="cashier-tile group flex flex-col justify-between gap-3 rounded-2xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="grid size-9 place-items-center rounded-xl bg-brand/12 text-brand-300">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <ArrowUpRight className="size-4 text-fog transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-300" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-[0.875rem] font-bold text-white">{flow.title}</p>
                      <p className="mt-0.5 text-[0.75rem] text-fog">{flow.hint}</p>
                    </div>
                    <LinkPending label={`Abriendo ${flow.title}…`} />
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 text-[0.8125rem]">
            <Link
              href={`/${locale}/panel/ventas/presencial`}
              className="group inline-flex items-center gap-1.5 font-semibold text-brand-300 hover:text-white"
            >
              Venta presencial completa
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              <LinkPending label="Abriendo ventas…" />
            </Link>
            <Link
              href={`/${locale}/panel/caja?vista=movimientos`}
              className="inline-flex items-center gap-1.5 text-fog hover:text-mist"
            >
              Ver movimientos de caja
              <LinkPending label="Abriendo movimientos…" />
            </Link>
          </div>
        </div>

        {/* Bloque derecho (5 cols): Buscador en vivo de cliente + Check-in */}
        <div className="cashier-card flex min-w-0 flex-col justify-between gap-5 rounded-[1.5rem] p-5 sm:p-6 lg:col-span-5">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[0.65rem] font-bold tracking-[0.16em] text-brand-300 uppercase">
              <UserCheck className="size-3.5" aria-hidden="true" />
              Acceso y recepción
            </span>
            <h2 className="mt-2.5 text-[1.25rem] font-black tracking-tight text-white sm:text-[1.35rem]">
              Buscar cliente al instante
            </h2>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-fog">
              Escribí nombre o teléfono para abrir su ficha, revisar vigencia o cobrar un abono.
            </p>

            <form
              action={`/${locale}/panel/clientes`}
              method="GET"
              className="mt-4 flex items-center gap-1.5 rounded-2xl border border-white/12 bg-[#09090b] p-1.5 transition-colors focus-within:border-brand/65 focus-within:ring-2 focus-within:ring-brand/20"
            >
              <Search className="ml-2.5 size-4 shrink-0 text-fog" aria-hidden="true" />
              <input
                type="search"
                name="q"
                maxLength={80}
                placeholder="Nombre o teléfono…"
                aria-label="Buscar cliente por nombre o teléfono"
                className="h-10 min-w-0 flex-1 bg-transparent px-2 text-[0.875rem] text-white outline-none placeholder:text-fog"
              />
              <button
                type="submit"
                className="h-10 shrink-0 rounded-xl bg-brand px-4 text-[0.8125rem] font-bold text-onbrand transition-colors hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
              >
                Buscar
              </button>
            </form>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <Link
                href={`/${locale}/panel/clientes?intent=checkin`}
                className="cashier-row flex min-h-11 items-center justify-center gap-2 rounded-xl border-brand/25 bg-brand/[0.08] px-3 py-2 text-[0.8125rem] font-semibold text-brand-300 hover:text-white"
              >
                <UserCheck className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Marcar entrada</span>
                <LinkPending label="Abriendo entradas…" />
              </Link>
              <Link
                href={`/${locale}/panel/clientes?intent=new`}
                className="cashier-row flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-[0.8125rem] font-semibold text-mist hover:text-white"
              >
                <UserPlus className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Crear ficha</span>
                <LinkPending label="Creando ficha…" />
              </Link>
            </div>
          </div>

          <p className="border-t border-white/10 pt-3.5 text-[0.72rem] text-fog">
            Atajo rápido: presioná{" "}
            <kbd className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-sans text-[0.68rem] font-semibold text-mist">
              Ctrl + K
            </kbd>{" "}
            para buscar desde cualquier pantalla.
          </p>
        </div>
      </section>

      {/* ---------- 3. Ritmo operativo del día (3 columnas) ---------- */}
      <section aria-label="Ritmo operativo de hoy" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Agenda y clases de hoy (4 cols) */}
        <div className="cashier-card flex min-w-0 flex-col gap-4 rounded-[1.5rem] p-5 sm:p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[0.6875rem] font-bold tracking-[0.15em] text-fog uppercase">
              Agenda de hoy
            </h2>
            <Link
              href={`/${locale}/panel/operacion?tab=bookings`}
              className="text-[0.75rem] font-semibold text-brand-300 hover:text-white"
            >
              Ver todo →
              <LinkPending label="Abriendo reservas…" />
            </Link>
          </div>

          {operationError ? (
            <DataUnavailable locale={locale} code={operationError} />
          ) : (
            <>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="display-xl text-[2.25rem] leading-none text-white tabular-nums">
                      {bookingsToday}
                    </p>
                    <p className="mt-1 text-[0.75rem] text-fog">
                      reserva{bookingsToday === 1 ? "" : "s"} confirmada{bookingsToday === 1 ? "" : "s"}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-ok/25 bg-ok/10 px-2.5 py-1 text-[0.7rem] font-semibold text-ok tabular-nums">
                    {attendedToday} asist.
                  </span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand to-ok transition-[width] duration-500"
                    style={{ width: `${attendancePct}%` }}
                  />
                </div>
              </div>

              {todaySessions.length > 0 ? (
                <ul className="space-y-2">
                  {todaySessions.map((session) => {
                    const fillPct =
                      session.capacity > 0
                        ? Math.min(100, Math.round((session.bookedCount / session.capacity) * 100))
                        : 0;
                    return (
                      <li
                        key={session.id}
                        className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[0.8125rem] font-semibold text-white">
                              {session.className}
                            </p>
                            <p className="mt-0.5 truncate text-[0.72rem] text-fog">
                              <span className="font-medium text-brand-300 tabular-nums">
                                {session.timeLabel}
                              </span>
                              {session.room ? ` · ${session.room}` : ""}
                            </p>
                          </div>
                          <span className="shrink-0 text-[0.72rem] font-semibold text-mist tabular-nums">
                            {session.bookedCount}/{session.capacity}
                          </span>
                        </div>
                        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-brand"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="my-auto rounded-xl border border-dashed border-white/10 px-3.5 py-5 text-center text-[0.78rem] leading-relaxed text-fog">
                  Sin clases programadas hoy. El acceso libre a sala de pesas sigue disponible.
                </p>
              )}
            </>
          )}
        </div>

        {/* Pendientes y bandeja de atención (4 cols) */}
        <div className="cashier-card flex min-w-0 flex-col gap-3 rounded-[1.5rem] p-5 sm:p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[0.6875rem] font-bold tracking-[0.15em] text-fog uppercase">
              Pendientes de hoy
            </h2>
            {!operationError ? (
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[0.65rem] font-bold uppercase",
                  unreadMessages > 0
                    ? "bg-alert/15 text-alert"
                    : "bg-ok/12 text-ok",
                )}
              >
                {unreadMessages > 0 ? "Con avisos" : "Al día"}
              </span>
            ) : null}
          </div>

          <div className="flex flex-1 flex-col gap-2">
            <Link
              href={`/${locale}/panel/operacion?tab=messages`}
              className="cashier-row flex min-h-14 items-center gap-3 rounded-xl px-3.5 py-2.5"
            >
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-xl",
                  unreadMessages > 0 ? "bg-alert/15 text-alert" : "bg-ok/12 text-ok",
                )}
              >
                {unreadMessages > 0 ? (
                  <MessageSquare className="size-4" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.84rem] font-semibold text-white">
                  Mensajes sin leer
                </span>
                <span className="block truncate text-[0.72rem] text-fog">
                  {unreadMessages > 0 ? "Revisar bandeja de contacto" : "Bandeja de contacto al día"}
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[0.72rem] font-bold tabular-nums",
                  unreadMessages > 0 ? "bg-alert text-night" : "bg-white/[0.06] text-mist",
                )}
              >
                {unreadMessages}
              </span>
              <LinkPending label="Abriendo mensajes…" />
            </Link>

            <Link
              href={`/${locale}/panel/ventas/online`}
              className="cashier-row flex min-h-14 items-center gap-3 rounded-xl px-3.5 py-2.5"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-300">
                <ShoppingBag className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.84rem] font-semibold text-white">
                  Pedidos online
                </span>
                <span className="block truncate text-[0.72rem] text-fog">
                  Órdenes y comprobantes de la tienda
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-fog" aria-hidden="true" />
              <LinkPending label="Abriendo pedidos online…" />
            </Link>

            <Link
              href={`/${locale}/panel/operacion?tab=leads`}
              className="cashier-row flex min-h-14 items-center gap-3 rounded-xl px-3.5 py-2.5"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-mist">
                <Users className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.84rem] font-semibold text-white">
                  Prospectos
                </span>
                <span className="block truncate text-[0.72rem] text-fog">
                  Seguimiento de nuevos interesados
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-fog" aria-hidden="true" />
              <LinkPending label="Abriendo prospectos…" />
            </Link>

            {permissions.receivables ? (
              <Link
                href={`/${locale}/panel/cuentas`}
                className="cashier-row flex min-h-14 items-center gap-3 rounded-xl border-brand/25 bg-brand/[0.07] px-3.5 py-2.5"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand-300">
                  <Wallet className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.84rem] font-semibold text-white">
                    Cuentas por cobrar
                  </span>
                  <span className="block truncate text-[0.72rem] text-mist">
                    {pendingInvoices === null
                      ? "Lista de clientes con saldo"
                      : pendingInvoices === 0
                        ? "Sin pendientes informados"
                        : "Revisar saldos pendientes"}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-brand/20 px-2 py-0.5 text-[0.7rem] font-bold text-brand-300 tabular-nums">
                  {pendingInvoices === null ? "Activo" : pendingInvoices}
                </span>
                <LinkPending label="Abriendo cuentas por cobrar…" />
              </Link>
            ) : null}
          </div>
        </div>

        {/* Operación y respaldo del local (4 cols) */}
        <div className="cashier-card flex min-w-0 flex-col gap-3 rounded-[1.5rem] p-5 sm:p-6 lg:col-span-4">
          <h2 className="text-[0.6875rem] font-bold tracking-[0.15em] text-fog uppercase">
            Operación del local
          </h2>

          {/* Contingencia destacada con acento carmesí sutil */}
          <Link
            href={`/${locale}/panel/contingencia`}
            className="group flex items-start gap-3.5 rounded-2xl border border-[#d81a22]/30 bg-gradient-to-br from-[#d81a22]/14 via-[#1c1012] to-[#121215] p-4 transition-all hover:border-[#d81a22]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#d81a22]/20 text-[#ff858a]">
              <WifiOff className="size-4.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[0.875rem] font-bold text-white">
                  Contingencia (sin internet)
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-[#ff858a] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
              </span>
              <span className="mt-0.5 block text-[0.75rem] leading-snug text-mist">
                Libreta de emergencia y hoja imprimible para cortes de red o energía.
              </span>
            </span>
            <LinkPending label="Abriendo contingencia…" />
          </Link>

          <div className="flex flex-1 flex-col gap-2">
            <Link
              href={`/${locale}/panel/productos`}
              className="cashier-row flex min-h-12 items-center gap-3 rounded-xl px-3.5 py-2 text-[0.84rem] font-semibold text-mist hover:text-white"
            >
              <Package className="size-4 shrink-0 text-brand-300" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Productos y stock</span>
              <ArrowRight className="size-3.5 shrink-0 text-fog" aria-hidden="true" />
              <LinkPending label="Abriendo productos…" />
            </Link>
            <Link
              href={`/${locale}/panel/progreso`}
              className="cashier-row flex min-h-12 items-center gap-3 rounded-xl px-3.5 py-2 text-[0.84rem] font-semibold text-mist hover:text-white"
            >
              <ClipboardCheck className="size-4 shrink-0 text-brand-300" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Asistencia e historial</span>
              <ArrowRight className="size-3.5 shrink-0 text-fog" aria-hidden="true" />
              <LinkPending label="Abriendo asistencia…" />
            </Link>
            <Link
              href={`/${locale}/panel/operacion`}
              className="cashier-row flex min-h-12 items-center gap-3 rounded-xl px-3.5 py-2 text-[0.84rem] font-semibold text-mist hover:text-white"
            >
              <CalendarDays className="size-4 shrink-0 text-brand-300" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Clases y reservas</span>
              <ArrowRight className="size-3.5 shrink-0 text-fog" aria-hidden="true" />
              <LinkPending label="Abriendo clases…" />
            </Link>
          </div>
        </div>
      </section>

      {/* ---------- 4. Bóveda de permisos delegados (sólo si hay alguno encendido) ---------- */}
      {delegatedLinks.length > 0 ? (
        <section
          aria-labelledby="cajero-delegados-titulo"
          className="rounded-[1.5rem] border border-brand/25 bg-gradient-to-r from-[#21190a] via-[#141316] to-[#111114] p-5 shadow-[inset_0_1px_0_rgba(252,224,150,0.14)] sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/35 bg-brand/15 text-brand-300">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="cajero-delegados-titulo"
                  className="text-[0.875rem] font-bold tracking-tight text-white"
                >
                  Permisos activos de caja
                </h2>
                <p className="text-[0.75rem] text-fog">
                  Vistas financieras extra encendidas desde Personal y roles.
                </p>
              </div>
            </div>
            <span className="rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-[0.6875rem] font-bold text-brand-300">
              {finanzasModule?.children.length || 1} habilitado{(finanzasModule?.children.length || 1) === 1 ? "" : "s"}
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {delegatedLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="cashier-tile group flex items-center gap-3 rounded-xl px-4 py-3"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand-300">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.84rem] font-semibold text-white">
                      {item.label}
                    </span>
                    <span className="block truncate text-[0.7rem] text-fog">
                      {item.hint}
                    </span>
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-brand-300 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  <LinkPending label={`Abriendo ${item.label}…`} />
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
