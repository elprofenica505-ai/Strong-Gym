import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  Package,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  UserPlus,
  Wallet,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { FinanceUnavailable } from "@/components/admin/finance-unavailable";
import { LinkPending } from "@/components/ui/link-pending";
import type { Locale } from "@/i18n/config";
import type { PanelModule } from "@/lib/admin/modules";
import { roleLabel } from "@/lib/auth/current-user";
import type { CashSummary } from "@/lib/data/queries";
import type { CashierPermissions } from "@/lib/finance/cashier-permissions";
import { cn } from "@/lib/utils";

interface QuickAction {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
  primary?: boolean;
}

export interface CashierHomeProps {
  locale: Locale;
  fullName: string;
  dateLabel: string;
  permissions: CashierPermissions;
  finanzasModule: PanelModule | null;
  summary: CashSummary | null;
  financeError: { code: string; message: string } | null;
  operationError: string | null;
  bookingsToday: number;
  attendedToday: number;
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
 * Inicio enfocado del rol Cajero («Mostrador de turno»).
 * Mantiene sólo lo operativo del día: estado del turno, cuatro accesos rápidos,
 * pendientes de hoy y las vistas extra que administración haya encendido.
 * No muestra gráficas ni totales globales del gimnasio.
 */
export function CashierHome({
  locale,
  fullName,
  dateLabel,
  permissions,
  finanzasModule,
  summary,
  financeError,
  operationError,
  bookingsToday,
  attendedToday,
  unreadMessages,
}: CashierHomeProps) {
  const firstName = fullName.trim().split(/\s+/)[0] || "";
  const registerOpen = isRegisterOpen(summary);
  const label = roleLabel("cashier", locale);

  const quickActions: QuickAction[] = [
    {
      title: "Venta presencial",
      description: "Cobrar pase, plan o atención en recepción.",
      href: `/${locale}/panel/ventas/presencial`,
      icon: ShoppingCart,
      primary: true,
    },
    {
      title: "Registrar entrada",
      description: "Buscar cliente y marcar su asistencia de hoy.",
      href: `/${locale}/panel/clientes?intent=checkin`,
      icon: UserCheck,
    },
    {
      title:
        registerOpen === true
          ? "Cerrar turno y arqueo"
          : registerOpen === false
            ? "Abrir turno de caja"
            : "Turno y arqueo",
      description:
        registerOpen === true
          ? "Revisar tu turno abierto, contar y cerrar caja."
          : "Abrir tu caja del turno y consultar movimientos.",
      href: `/${locale}/panel/caja?vista=turno`,
      icon: Banknote,
    },
    {
      title: "Contingencia (sin internet)",
      description: "Revisar la libreta de emergencia y hoja de respaldo.",
      href: `/${locale}/panel/contingencia`,
      icon: WifiOff,
    },
  ];

  const delegatedLinks = finanzasModule
    ? [
        ...finanzasModule.children.map((child) => ({
          id: child.id,
          label: child.label,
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
          href: `/${locale}${finanzasModule.href}`,
          icon: Wallet,
        },
      ]
    : [];

  const secondaryLinks = [
    { label: "Clases y reservas", href: `/${locale}/panel/operacion`, icon: CalendarDays },
    { label: "Productos y stock", href: `/${locale}/panel/productos`, icon: Package },
    { label: "Pedidos online", href: `/${locale}/panel/ventas/online`, icon: ShoppingBag },
    { label: "Crear ficha", href: `/${locale}/panel/clientes?intent=new`, icon: UserPlus },
  ];

  const pendingInvoices = summary?.pendingInvoices ?? null;

  return (
    <>
      <section className="relative overflow-hidden border-b border-brand/25 bg-gradient-to-br from-brand/[0.10] via-cloud to-cloud pt-10 pb-8 sm:pt-12 sm:pb-10">
        <div
          className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#d81a22] via-brand to-transparent"
          aria-hidden="true"
        />
        <div className="absolute inset-0 bg-grid opacity-35" aria-hidden="true" />
        <div className="container-x relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand-soft/80 px-3.5 py-1.5 text-[0.6875rem] font-bold tracking-[0.14em] text-brand-300 uppercase">
              <span className="size-1.5 rounded-full bg-[#d81a22]" aria-hidden="true" />
              Mostrador de turno
            </span>
            <h1 className="display-xl mt-4 text-[2rem] leading-[0.94] text-ink sm:text-[2.75rem] lg:text-[3.25rem]">
              {firstName ? `Buen turno, ${firstName}` : "Mostrador de caja"}
            </h1>
            <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-mist">
              Atención rápida del día: entradas, ventas presenciales y tu caja en un solo lugar.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5 text-[0.8125rem] text-fog">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/35 bg-brand/10 px-2.5 py-0.5 text-[0.75rem] font-semibold text-brand-300">
                {label}
              </span>
              {fullName ? <span className="text-mist">{fullName}</span> : null}
              <span aria-hidden="true">·</span>
              <span className="capitalize">{dateLabel}</span>
            </div>
          </div>

          <Link
            href={`/${locale}/panel/caja?vista=turno`}
            className={cn(
              "group flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:min-w-[17rem]",
              registerOpen === true
                ? "border-ok/35 bg-ok/[0.08] hover:border-ok/60"
                : registerOpen === false
                  ? "border-brand/35 bg-card/90 hover:border-brand"
                  : "border-line bg-card/90 hover:border-brand/50",
            )}
          >
            <span
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-xl",
                registerOpen === true
                  ? "bg-ok/15 text-ok"
                  : registerOpen === false
                    ? "bg-brand/15 text-brand-300"
                    : "bg-card-2 text-fog",
              )}
            >
              <Banknote className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-[0.6875rem] font-bold tracking-[0.12em] uppercase">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    registerOpen === true
                      ? "animate-pulse bg-ok"
                      : registerOpen === false
                        ? "bg-brand"
                        : "bg-fog",
                  )}
                  aria-hidden="true"
                />
                <span
                  className={
                    registerOpen === true
                      ? "text-ok"
                      : registerOpen === false
                        ? "text-brand-300"
                        : "text-fog"
                  }
                >
                  Estado de caja
                </span>
              </span>
              <span className="mt-0.5 block text-[0.9375rem] font-semibold text-ink">
                {registerOpen === true
                  ? "Turno abierto"
                  : registerOpen === false
                    ? "Sin turno abierto"
                    : "Estado no disponible"}
              </span>
              <span className="block text-[0.75rem] text-fog">
                {registerOpen === true
                  ? "Ir al arqueo o cerrar turno"
                  : registerOpen === false
                    ? "Tocá para abrir tu caja"
                    : "Abrí Caja para verificar"}
              </span>
            </span>
            <ArrowRight
              className="size-4 shrink-0 text-fog transition-transform group-hover:translate-x-0.5 group-hover:text-brand-300"
              aria-hidden="true"
            />
            <LinkPending label="Abriendo Caja…" />
          </Link>
        </div>
      </section>

      <section className="py-8 sm:py-10">
        <div className="container-x flex flex-col gap-8">
          {/* Accesos rápidos principales */}
          <div aria-labelledby="cajero-accesos-titulo">
            <h2
              id="cajero-accesos-titulo"
              className="mb-3 text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase"
            >
              Accesos rápidos
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className={cn(
                      "group flex flex-col justify-between gap-4 rounded-2xl border p-5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                      action.primary
                        ? "border-brand/50 bg-gradient-to-br from-brand/15 via-card to-card hover:border-brand"
                        : "border-line bg-card hover:border-brand/50 hover:bg-card-2/60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={cn(
                          "grid size-11 shrink-0 place-items-center rounded-xl",
                          action.primary
                            ? "bg-brand text-onbrand"
                            : "bg-brand/10 text-brand-300",
                        )}
                      >
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <ArrowRight
                        className="size-4 text-fog transition-transform group-hover:translate-x-0.5 group-hover:text-brand-300"
                        aria-hidden="true"
                      />
                    </div>
                    <div>
                      <p className="text-[1rem] font-bold text-ink">{action.title}</p>
                      <p className="mt-1 text-[0.8125rem] leading-relaxed text-fog">
                        {action.description}
                      </p>
                    </div>
                    <LinkPending label={`Abriendo ${action.title}…`} />
                  </Link>
                );
              })}
            </div>
          </div>

          {financeError ? (
            <FinanceUnavailable
              locale={locale}
              code={financeError.code}
              message={financeError.message}
            />
          ) : null}

          {/* Pendientes y movimiento operativo de hoy */}
          <div aria-labelledby="cajero-hoy-titulo">
            <h2
              id="cajero-hoy-titulo"
              className="mb-3 text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase"
            >
              Pendientes de hoy
            </h2>
            {operationError ? (
              <DataUnavailable locale={locale} code={operationError} />
            ) : (
              <div
                className={cn(
                  "grid gap-3 sm:grid-cols-2",
                  permissions.receivables && "lg:grid-cols-3",
                )}
              >
                <Link
                  href={`/${locale}/panel/operacion?tab=bookings`}
                  className="group flex items-center gap-3.5 rounded-2xl border border-line bg-card px-4 py-4 transition-colors hover:border-brand/45"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-300">
                    <CalendarDays className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.75rem] font-medium text-fog">
                      Reservas de hoy
                    </span>
                    <span className="mt-0.5 block text-[1.125rem] font-bold text-ink tabular-nums">
                      {bookingsToday}
                    </span>
                    <span className="block text-[0.75rem] text-mist">
                      {attendedToday} asistencia{attendedToday === 1 ? "" : "s"} marcada{attendedToday === 1 ? "" : "s"}
                    </span>
                  </span>
                  <ArrowRight className="size-4 text-fog group-hover:text-brand-300" aria-hidden="true" />
                  <LinkPending label="Abriendo reservas…" />
                </Link>

                <Link
                  href={`/${locale}/panel/operacion?tab=messages`}
                  className="group flex items-center gap-3.5 rounded-2xl border border-line bg-card px-4 py-4 transition-colors hover:border-brand/45"
                >
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-xl",
                      unreadMessages > 0
                        ? "bg-alert/15 text-alert"
                        : "bg-ok/10 text-ok",
                    )}
                  >
                    {unreadMessages > 0 ? (
                      <MessageSquare className="size-5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="size-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.75rem] font-medium text-fog">
                      Mensajes sin leer
                    </span>
                    <span className="mt-0.5 block text-[1.125rem] font-bold text-ink tabular-nums">
                      {unreadMessages}
                    </span>
                    <span className="block text-[0.75rem] text-mist">
                      {unreadMessages > 0 ? "Revisar bandeja de contacto" : "Bandeja al día"}
                    </span>
                  </span>
                  <ArrowRight className="size-4 text-fog group-hover:text-brand-300" aria-hidden="true" />
                  <LinkPending label="Abriendo mensajes…" />
                </Link>

                {permissions.receivables ? (
                  <Link
                    href={`/${locale}/panel/cuentas`}
                    className="group flex items-center gap-3.5 rounded-2xl border border-brand/25 bg-card px-4 py-4 transition-colors hover:border-brand"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-300">
                      <Wallet className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.75rem] font-medium text-fog">
                        Cuentas por cobrar
                      </span>
                      <span className="mt-0.5 block text-[1.125rem] font-bold text-ink tabular-nums">
                        {pendingInvoices === null ? "Habilitado" : pendingInvoices}
                      </span>
                      <span className="block text-[0.75rem] text-mist">
                        {pendingInvoices === null
                          ? "Ver lista de clientes con saldo"
                          : pendingInvoices === 0
                            ? "Sin pendientes informados"
                            : "Abrir lista de pendientes"}
                      </span>
                    </span>
                    <ArrowRight className="size-4 text-fog group-hover:text-brand-300" aria-hidden="true" />
                    <LinkPending label="Abriendo cuentas por cobrar…" />
                  </Link>
                ) : null}
              </div>
            )}
          </div>

          {/* Permisos extra encendidos por administración */}
          {delegatedLinks.length > 0 ? (
            <div aria-labelledby="cajero-delegados-titulo">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="cajero-delegados-titulo"
                  className="text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase"
                >
                  Permisos activos de caja
                </h2>
                <p className="text-[0.75rem] text-fog">
                  Habilitados por administración desde Personal y roles.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {delegatedLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="group flex min-h-13 items-center gap-3 rounded-2xl border border-brand/25 bg-brand-soft/40 px-4 py-3 text-[0.875rem] font-semibold text-ink transition-colors hover:border-brand hover:bg-brand-soft/75"
                    >
                      <Icon className="size-4 shrink-0 text-brand-300" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      <ArrowRight className="size-3.5 shrink-0 text-brand-300" aria-hidden="true" />
                      <LinkPending label={`Abriendo ${item.label}…`} />
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Otros accesos frecuentes del local */}
          <div aria-labelledby="cajero-otros-titulo">
            <h2
              id="cajero-otros-titulo"
              className="mb-3 text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase"
            >
              Otros accesos del mostrador
            </h2>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {secondaryLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex min-h-12 items-center gap-2.5 rounded-xl border border-line bg-cloud px-3.5 py-2.5 text-[0.8125rem] font-medium text-mist transition-colors hover:border-brand/45 hover:text-ink"
                  >
                    <Icon className="size-4 shrink-0 text-fog group-hover:text-brand-300" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <LinkPending label={`Abriendo ${item.label}…`} />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
