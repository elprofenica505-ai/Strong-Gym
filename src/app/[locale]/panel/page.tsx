import { readData } from "@/lib/data/read-result";
import { readFinance } from "@/lib/finance/read-result";
import { getTrainerAccessAdmin } from "@/lib/data/queries";
import { CashierHome } from "@/components/admin/cashier-home";
import { CashierShiftGate } from "@/components/admin/cashier-shift-gate";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { FinanceUnavailable } from "@/components/admin/finance-unavailable";
import {
  ActionCenter,
  CashTodayStrip,
  DigitalActivity,
  FinanceOverview,
  OverviewMetric,
  WeeklyActivity,
} from "@/components/admin/dashboard-overview";
import { ActivityTrendChart, FinanceTrendChart } from "@/components/admin/dashboard-trend-chart";
import { buildActivityTrendPeriods, buildFinanceTrendPeriods } from "@/lib/admin/dashboard-trends";
import type { Metadata } from "next";
import Link from "next/link";
import { canAccessPanel, isAdminRole, roleLabel } from "@/lib/auth/current-user";
import { LinkPending } from "@/components/ui/link-pending";
import { panelAccess, visibleModules, type PanelModule } from "@/lib/admin/modules";
import { CalendarCheck, CalendarDays, MessageSquare, ShieldAlert, Users } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/i18n/config";
import { redirect } from "next/navigation";
import { SectionHeading } from "@/components/ui/section";
import { ButtonLink } from "@/components/ui/button";
import {
  CASHIER_PERMISSIONS_ALL,
  CASHIER_PERMISSIONS_OFF,
  type CashierPermissions,
} from "@/lib/finance/cashier-permissions";
import {
  countMembers,
  getAllBookings,
  getCashierPermissions,
  getCashSummary,
  getContactMessages,
  getCurrentUser,
  getDailyCash,
  getMonthlyPnl,
  getRecentTransactions,
  getSessionsForWeek,
} from "@/lib/data/queries";
import { formatManaguaTime, getManaguaClockParts } from "@/lib/finance/cashier-shift";
import { demoAdminBookings, demoAdminClasses, demoAdminMessages } from "@/lib/data/demo-admin";
import { formatDateNumeric, getWeekRange, gymNow, weekDays as getWeekDays } from "@/lib/schedule";
import { DEMO_MODE } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: "Panel de gestión",
    robots: { index: false, follow: false },
  };
}

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export default async function PanelHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "es";
  const dict = getDictionary(locale);
  const demo = DEMO_MODE;
  const user = await getCurrentUser();

  if (!demo && !user) redirect(`/${locale}/ingresar`);

  // Un fallo de RLS/red o un perfil inexistente no es una denegación por rol.
  if (!demo && user && user.profileStatus !== "ready") {
    const es = locale === "es";
    return (
      <section className="container-x flex min-h-[70vh] flex-col items-center justify-center gap-5 py-24 text-center">
        <ShieldAlert className="size-8 text-alert" aria-hidden="true" />
        <h1 className="display-xl text-[1.75rem]">
          {es ? "No pudimos verificar tu perfil" : "We could not verify your profile"}
        </h1>
        <p className="max-w-lg text-fog">
          {es
            ? "Tu sesión está iniciada, pero no se pudo leer un perfil válido en public.profiles. No cambiamos tu rol ni habilitamos acceso sin verificarlo."
            : "You are signed in, but a valid public.profiles record could not be read. Your role was not changed and access remains protected."}
        </p>
        <p className="max-w-full break-all font-mono text-xs text-fog">
          ID: {user.id} ·{" "}
          {user.profileStatus === "missing"
            ? es ? "Perfil no visible o inexistente" : "Profile missing or not visible"
            : es ? "Error al leer el perfil" : "Profile read error"}
        </p>
      </section>
    );
  }

  // El entrenador tiene su propio módulo: "Mis clientes".
  if (!demo && user?.role === "trainer" && canAccessPanel(user)) redirect(`/${locale}/panel/entrenador`);

  if (!demo && !canAccessPanel(user)) {
    return (
      <section className="container-x flex min-h-[70vh] flex-col items-center justify-center py-24 text-center">
        <span className="grid size-14 place-items-center rounded-full border border-alert/40 bg-alert/10 text-alert">
          <ShieldAlert className="size-6" aria-hidden="true" />
        </span>
        <h1 className="display-xl mt-5 text-[1.75rem] sm:text-[2.25rem]">{dict.admin.noAccess}</h1>
        <p className="mt-3 max-w-md text-[0.9375rem] leading-relaxed text-fog">{dict.admin.noAccessHint}</p>
        <div className="mt-7">
          <ButtonLink href={`/${locale}/mi-cuenta`} variant="outline" size="lg">
            {dict.account.title}
          </ButtonLink>
        </div>
      </section>
    );
  }

  const role = user?.role ?? null;
  const access = panelAccess(role, demo);

  // Cuenta de entrenador: sin módulos de gestión todavía.
  if (!demo && access === "none") {
    return (
      <TrainerNotice locale={locale} />
    );
  }

  const now = gymNow();

  // El cajero entra a su «Mostrador de turno»: si aún no abrió su propio turno
  // se muestra la pantalla de bienvenida neón; si ya está abierto, sólo ve el
  // resumen y los movimientos aislados de su turno actual.
  if (!demo && role === "cashier" && user) {
    const initialClock = getManaguaClockParts(now, locale);
    const [opResult, permissionResult, summaryResult] = await Promise.all([
      readData(() => Promise.all([getAllBookings(), getContactMessages(), getSessionsForWeek()])),
      readFinance(() => getCashierPermissions()),
      readFinance(() => getCashSummary()),
    ]);

    if (!summaryResult.ok) {
      return (
        <CashierShiftGate
          locale={locale}
          fullName={user.fullName}
          status="error"
          initialClock={initialClock}
          errorCode={summaryResult.code}
        />
      );
    }

    const openRegister = summaryResult.data.openRegister ?? null;
    if (!openRegister) {
      return (
        <CashierShiftGate
          locale={locale}
          fullName={user.fullName}
          status="closed"
          initialClock={initialClock}
        />
      );
    }

    if (openRegister.openedById && openRegister.openedById !== user.id) {
      return (
        <CashierShiftGate
          locale={locale}
          fullName={user.fullName}
          status="other_user"
          initialClock={initialClock}
          blockedByName={openRegister.openedByName ?? null}
          blockedOpenedAtLabel={formatManaguaTime(openRegister.openedAt, locale)}
        />
      );
    }

    const cashierPermissions = permissionResult.ok
      ? permissionResult.data
      : CASHIER_PERMISSIONS_OFF;
    const recentResult = await readFinance(() => getRecentTransactions(30));

    const todayNumeric = formatDateNumeric(now, "es");
    const intlLocale = locale === "en" ? "en-US" : "es-NI";
    const timeFormatter = new Intl.DateTimeFormat(intlLocale, {
      timeZone: "America/Managua",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    const bookingsTodayList = opResult.ok
      ? opResult.data[0].filter(
          (b) =>
            b.status !== "cancelled" &&
            formatDateNumeric(new Date(b.session.starts_at), "es") === todayNumeric,
        )
      : [];
    const attendedToday = bookingsTodayList.filter((b) => b.status === "attended").length;
    const unreadMessages = opResult.ok
      ? opResult.data[1].filter((m) => !m.is_read).length
      : 0;
    const todaySessions = opResult.ok
      ? [...opResult.data[2].sessions]
          .filter(
            (s) =>
              s.status !== "cancelled" &&
              formatDateNumeric(new Date(s.starts_at), "es") === todayNumeric,
          )
          .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
          .slice(0, 3)
          .map((s) => ({
            id: s.id,
            timeLabel: timeFormatter.format(new Date(s.starts_at)),
            className: locale === "en" ? s.gymClass.name_en : s.gymClass.name_es,
            room: s.room,
            bookedCount: s.bookedCount,
            capacity: s.capacity,
          }))
      : [];
    const finanzasModule =
      visibleModules(role, false, cashierPermissions).find((m) => m.id === "finanzas") ?? null;
    const openedAtLabel = formatManaguaTime(openRegister.openedAt, locale);

    return (
      <CashierHome
        locale={locale}
        fullName={user.fullName}
        greeting={initialClock.greeting}
        shiftLabel={initialClock.shiftLabel}
        initialTimeLabel={initialClock.timeShort}
        dateLabel={initialClock.dateLabel}
        openedAtLabel={openedAtLabel}
        permissions={cashierPermissions}
        finanzasModule={finanzasModule}
        summary={summaryResult.data}
        recentTransactions={recentResult.ok ? recentResult.data : []}
        operationError={opResult.ok ? null : opResult.code}
        bookingsToday={bookingsTodayList.length}
        attendedToday={attendedToday}
        todaySessions={todaySessions}
        unreadMessages={unreadMessages}
      />
    );
  }

  const modules = visibleModules(role, demo).filter((m) => m.id !== "inicio");

  /* ---------- Operación: reservas, clientes y mensajes ---------- */
  let bookingsRaw: Awaited<ReturnType<typeof getAllBookings>> = [];
  let messages: Awaited<ReturnType<typeof getContactMessages>> = [];
  let memberCount = 0;
  let scheduledClassCount = 0;
  let operationError: string | null = null;

  if (demo) {
    bookingsRaw = [];
    messages = demoAdminMessages();
    memberCount = 942;
  } else {
    const result = await readData(() =>
      Promise.all([getAllBookings(), getContactMessages(), countMembers(), getSessionsForWeek()]),
    );
    if (!result.ok) {
      operationError = result.code;
    } else {
      [bookingsRaw, messages, memberCount] = [result.data[0], result.data[1], result.data[2]];
      scheduledClassCount = result.data[3].sessions.length;
    }
  }

  const todayParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Managua",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const todayKey = `${todayParts.find((part) => part.type === "year")?.value}-${todayParts.find((part) => part.type === "month")?.value}-${todayParts.find((part) => part.type === "day")?.value}`;
  const currentWeek = getWeekRange(now);
  const weekDays = getWeekDays(currentWeek);
  const monthParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Managua",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const monthKey = `${monthParts.find((part) => part.type === "year")?.value}-${monthParts.find((part) => part.type === "month")?.value}`;

  const activeBookings = demo
    ? demoAdminBookings()
        .filter((b) => b.status !== "cancelled")
        .map((b) => ({ startsAt: b.startsAt, status: b.status }))
    : bookingsRaw
        .filter((b) => b.status !== "cancelled")
        .map((b) => ({ startsAt: b.session.starts_at, status: b.status }));
  const weekDayKeys = new Set(weekDays.map((d) => formatDateNumeric(d, "es")));
  const bookingsThisWeek = activeBookings.filter((b) =>
    weekDayKeys.has(formatDateNumeric(new Date(b.startsAt), "es")),
  );
  const bookingsWeek = bookingsThisWeek.length;
  const attendedWeek = bookingsThisWeek.filter((b) => b.status === "attended").length;
  const messagesThisWeek = messages.filter((m) =>
    weekDayKeys.has(formatDateNumeric(new Date(m.created_at), "es")),
  );
  const messagesWeek = messagesThisWeek.length;
  const unreadMessages = messages.filter((m) => !m.is_read).length;
  if (demo) scheduledClassCount = demoAdminClasses().reduce((total, gymClass) => total + gymClass.sessionsThisWeek, 0);

  const activityDays = weekDays.map((d, i) => {
    const key = formatDateNumeric(d, "es");
    const dayBookings = bookingsThisWeek.filter((b) => formatDateNumeric(new Date(b.startsAt), "es") === key);
    return {
      label: WEEKDAYS[i],
      bookings: dayBookings.length,
      attended: dayBookings.filter((b) => b.status === "attended").length,
    };
  });

  /* ---------- Administración: pendientes de entrenadores ---------- */
  let pendingTrainerRequests: number | null = null;
  if (!demo && isAdminRole(role)) {
    const access = await readData(() => getTrainerAccessAdmin());
    if (access.ok) pendingTrainerRequests = access.data.requests.filter((r) => r.status === "pending").length;
  }

  /* ---------- Finanzas: sólo caja y administración ---------- */
  let finance: Awaited<ReturnType<typeof readFinance<[
    Awaited<ReturnType<typeof getCashSummary>>,
    Awaited<ReturnType<typeof getMonthlyPnl>>,
    Awaited<ReturnType<typeof getDailyCash>>,
  ]>>> | null = null;
  let cashierPermissions: CashierPermissions = CASHIER_PERMISSIONS_ALL;
  if (!demo && access !== "none") {
    const permissionResult = await readFinance(() => getCashierPermissions());
    if (!permissionResult.ok) {
      finance = permissionResult;
    } else {
      cashierPermissions = permissionResult.data;
      finance = await readFinance(() =>
        Promise.all([
          getCashSummary(),
          cashierPermissions.monthlyResult ? getMonthlyPnl(6) : Promise.resolve([]),
          cashierPermissions.monthlyResult ? getDailyCash(90) : Promise.resolve([]),
        ]),
      );
    }
  }

  return (
    <>
      <section className="relative overflow-hidden border-b border-brand/25 bg-cloud pt-10 pb-8 sm:pt-12 sm:pb-10">
        <div className="absolute inset-0 bg-grid opacity-50" aria-hidden="true" />
        <div className="container-x relative">
          <SectionHeading
            eyebrow="Panel de gestión"
            title="Resumen del gimnasio"
            subtitle="Lo importante primero: dinero registrado, movimiento del gimnasio y pendientes para hoy."
          />
          <p className="mt-4 text-[0.8125rem] text-fog">
            {user ? (
              <>
                {user.fullName} · <span className="font-semibold text-brand-300">{roleLabel(user.role, locale)}</span>
              </>
            ) : (
              <>{dict.demo.title}</>
            )}
          </p>
        </div>
      </section>

      <section className="py-8 sm:py-10">
        <div className="container-x flex flex-col gap-8">
          {demo ? (
            <p className="rounded-xl border border-brand/30 bg-brand/[0.06] px-4 py-3 text-[0.75rem] leading-relaxed text-mist">
              {dict.admin.demoNotice}
            </p>
          ) : null}

          {/* Cifras operativas clave */}
          {operationError ? (
            <DataUnavailable locale={locale} code={operationError} />
          ) : (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <OverviewMetric label="Clientes registrados" value={String(memberCount)} note="Fichas en el gimnasio" icon={Users} tone="red" />
              <OverviewMetric label="Reservas esta semana" value={String(bookingsWeek)} note="Clases no canceladas" icon={CalendarDays} tone="violet" />
              <OverviewMetric label="Asistencias marcadas" value={String(attendedWeek)} note="Estado de reserva: asistió" icon={CalendarCheck} tone="green" />
              <OverviewMetric label="Mensajes sin leer" value={String(unreadMessages)} note={`${messagesWeek} recibidos esta semana · bandeja reciente`} icon={MessageSquare} tone={unreadMessages ? "amber" : "green"} href={`/${locale}/panel/operacion`} />
            </div>
          )}

          {demo ? (
            <div className="rounded-2xl border border-line bg-card px-4 py-3 text-sm text-mist">
              {dict.admin.demoNotice} <span className="text-fog">Las cifras de dinero se ocultan en modo demo para no inventar resultados.</span>
            </div>
          ) : finance && !finance.ok ? (
            <FinanceUnavailable locale={locale} code={finance.code} message={finance.message} />
          ) : finance && finance.ok ? (
            <div className="flex flex-col gap-3">
              <FinanceOverview
                summary={finance.data[0]}
                monthlyRows={finance.data[1]}
                showMonthly={cashierPermissions.monthlyResult}
                monthKey={monthKey}
              />
              {cashierPermissions.monthlyResult ? (
                <FinanceTrendChart periods={buildFinanceTrendPeriods(finance.data[2], finance.data[1], todayKey)} />
              ) : <CashTodayStrip summary={finance.data[0]} showExpenses={cashierPermissions.expenses} />}
            </div>
          ) : null}

          {operationError ? null : (
            <>
              <div className="grid gap-4 xl:grid-cols-3">
                <WeeklyActivity days={activityDays} scheduledClasses={scheduledClassCount} />
                <DigitalActivity bookings={bookingsWeek} messages={messagesWeek} unread={unreadMessages} />
                {isAdminRole(role) && !demo ? (
                  <ActionCenter
                    locale={locale}
                    pendingTrainerRequests={pendingTrainerRequests}
                    unreadMessages={unreadMessages}
                    pendingInvoices={finance && finance.ok ? finance.data[0].pendingInvoices : null}
                    openRegister={finance && finance.ok ? Boolean(finance.data[0].openRegister) : null}
                  />
                ) : null}
              </div>
              <ActivityTrendChart
                periods={buildActivityTrendPeriods(
                  activeBookings,
                  messages.map((message) => ({ createdAt: message.created_at })),
                  todayKey,
                )}
              />
            </>
          )}

          {/* Módulos */}
          <div>
            <h2 className="mb-3 text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase">Módulos</h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {modules.map((m) => (
                <ModuleCard key={m.id} module={m} locale={locale} />
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function ModuleCard({ module, locale }: { module: PanelModule; locale: Locale }) {
  return (
    <div className={cn("flex flex-col rounded-2xl border border-line bg-card p-5")}>
      <Link href={`/${locale}${module.href}`} className="group flex items-center gap-2">
        <p className="text-[1rem] font-semibold text-ink group-hover:text-brand-300">{module.label} →</p>
        <LinkPending label={`Abriendo ${module.label}…`} />
      </Link>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-fog">{module.description}</p>
      {module.children.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3">
          {module.children.map((c) => (
            <li key={c.id}>
              <Link href={`/${locale}${c.href}`} className="inline-flex items-center gap-1.5 text-[0.8125rem] text-mist hover:text-brand-300">
                {c.label}
                <LinkPending label={`Abriendo ${c.label}…`} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function TrainerNotice({ locale }: { locale: Locale }) {
  const es = locale === "es";
  return (
    <section className="container-x flex min-h-[60vh] flex-col items-center justify-center gap-4 py-24 text-center">
      <h1 className="display-xl text-[1.75rem]">{es ? "Vista de entrenador en preparación" : "Trainer view in preparation"}</h1>
      <p className="max-w-lg text-fog">
        {es
          ? "Tu cuenta es de entrenador. La lista de tus clientes con asistencia se activará cuando se apruebe su ubicación en el menú. Mientras tanto no se muestran datos de gestión."
          : "Your account is a trainer account. Your client attendance list will appear once its menu location is approved."}
      </p>
    </section>
  );
}

/** Referencia a sesiones: el inicio no las usa todavía, se mantiene la lectura para la semana. */
export const _dashboardDataKeys = ["getSessionsForWeek"] as const;
