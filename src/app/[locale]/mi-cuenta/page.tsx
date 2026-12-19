import { readData } from "@/lib/data/read-result";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { ClientPass } from "@/components/crm/client-pass";
import type { Metadata } from "next";
import { AccountDashboard } from "@/components/account/account-dashboard";
import { Activity, ArrowUpRight, CalendarDays, CircleHelp, Dumbbell, Home, IdCard, Sparkles, Target, Utensils } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/i18n/config";
import { getCurrentUser, getMyBookings, getPlans, getMyAssignedPlan } from "@/lib/data/queries";
import { getMyProgress } from "@/lib/data/progress-queries";
import { MyProgress } from "@/components/account/my-progress";
import { NutritionCalculator } from "@/components/nutrition/nutrition-calculator";
import { getClientAttendance } from "@/lib/data/attendance-queries";
import { getMyAgeStatus } from "@/lib/data/age-queries";
import { AttendanceTable } from "@/components/attendance/attendance-table";
import { MfaSetup } from "@/components/auth/mfa-setup";
import { isStaffRole, requiresMfaRole } from "@/lib/auth/current-user";
import { ButtonLink } from "@/components/ui/button";
import Link from "next/link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);

  return {
    title: dict.account.title,
    description: dict.account.subtitle,
    robots: { index: false, follow: false },
  };
}

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "es";
  const dict = getDictionary(locale);

  const user = await getCurrentUser();
  const cliente = user ? !isStaffRole(user.role) : false;

  /*
   * Todo lo de la pantalla se pide **a la vez**, no uno detrás de otro (EX-06).
   *
   * Antes eran cinco consultas en fila: reservas y planes, después el plan
   * asignado, después el progreso, después la asistencia y al final la edad.
   * Cada una esperaba a la anterior, así que la pantalla tardaba la suma de
   * las cinco idas y vueltas. Ahora salen juntas y se espera la más lenta: el
   * cliente ve «Mi cuenta» en una sola ida y vuelta.
   *
   * Se mantiene lo que ya estaba bien: cada lectura falla por su cuenta. Un
   * problema con el plan no borra las reservas ni el progreso, y cada bloque
   * muestra su propio aviso.
   */
  const [result, assignedPlan, myProgress, myAttendance, ageResult] = await Promise.all([
    readData(() =>
      Promise.all([
        user ? getMyBookings(user.id) : Promise.resolve([]),
        getPlans(),
      ]),
    ),
    // Lectura separada: un fallo de plan no convierte el dato en «sin plan».
    user ? readData(getMyAssignedPlan) : Promise.resolve(null),
    // Progreso propio (00040). Si falla, el cliente ve un aviso, no «sin datos».
    cliente ? readData(getMyProgress) : Promise.resolve(null),
    cliente ? readData(() => getClientAttendance(null)) : Promise.resolve(null),
    // Menores de 18: cuenta activa, pero sin pase, reservas, progreso, asistencia ni calculadora (00047).
    cliente ? readData(getMyAgeStatus) : Promise.resolve(null),
  ]);

  if (!result.ok)
    return (
      <section className="container-x py-12">
        <DataUnavailable locale={locale} code={result.code} />
      </section>
    );
  const [bookings, plans] = result.data;
  const ageError = ageResult && !ageResult.ok ? ageResult.code : null;
  const ageStatus = ageResult && ageResult.ok ? ageResult.data : null;

  const showClientNavigation = Boolean(
    user && !isStaffRole(user.role) && ageStatus !== "minor" && !ageError,
  );
  const accountSections = [
    {
      href: "#carnet",
      label: locale === "es" ? "Carnet digital" : "Digital pass",
      description: locale === "es" ? "Mostrá tu acceso en recepción" : "Show your pass at reception",
      Icon: IdCard,
    },
    {
      href: "#plan-actual",
      label: locale === "es" ? "Mi plan" : "My plan",
      description: locale === "es" ? "Vigencia y beneficios" : "Validity and benefits",
      Icon: Activity,
    },
    {
      href: "#reservas",
      label: locale === "es" ? "Clases" : "Classes",
      description: locale === "es" ? "Reservá y revisá tus clases" : "Book and review classes",
      Icon: CalendarDays,
    },
    {
      href: `/${locale}/mi-cuenta/ejercicios/rutina`,
      label: locale === "es" ? "Mi entrenamiento" : "My training",
      description: locale === "es" ? "Rutinas, sesiones e historial" : "Routines, sessions and history",
      Icon: Dumbbell,
    },
    {
      href: "#progreso",
      label: locale === "es" ? "Mi progreso" : "My progress",
      description: locale === "es" ? "Medidas y objetivos" : "Measurements and goals",
      Icon: Target,
    },
    {
      href: "#asistencia",
      label: locale === "es" ? "Asistencia" : "Attendance",
      description: locale === "es" ? "Revisá tus visitas al gimnasio" : "Review your gym visits",
      Icon: CalendarDays,
    },
    {
      href: "#nutricion",
      label: locale === "es" ? "Nutrición" : "Nutrition",
      description: locale === "es" ? "Tu orientación nutricional" : "Your nutrition guidance",
      Icon: Utensils,
    },
    {
      href: `/${locale}/mi-cuenta/ayuda`,
      label: locale === "es" ? "Ayuda" : "Help",
      description: locale === "es" ? "Guías para usar tu cuenta" : "Guides for your account",
      Icon: CircleHelp,
    },
  ];

  return (
    <main className="account-app">
      <section className="account-hero">
        <div className="account-hero-grid" aria-hidden="true" />
        <div className="container-x account-hero-inner">
          <div className="account-hero-copy">
            <span className="account-hero-eyebrow">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {locale === "es" ? "STRONG · ÁREA DE SOCIO" : "STRONG · MEMBER SPACE"}
            </span>
            <h1 className="display-xl account-hero-title">
              {locale === "es" ? <>Tu espacio<span> de entrenamiento</span></> : <>Your training<span> space</span></>}
            </h1>
            <p className="account-hero-subtitle">{dict.account.subtitle}</p>
            <div className="account-hero-status">
              <span className="account-status-dot" aria-hidden="true" />
              {locale === "es" ? "CLASES · PROGRESO · BIENESTAR" : "CLASSES · PROGRESS · WELLNESS"}
            </div>
            {showClientNavigation ? (
              <div className="account-hero-actions">
                <Link href="#carnet" className="account-hero-primary">
                  <IdCard aria-hidden="true" />
                  {locale === "es" ? "Abrir mi carnet" : "Open my pass"}
                  <ArrowUpRight aria-hidden="true" />
                </Link>
                <Link href={`/${locale}/mi-cuenta/ejercicios/rutina`} className="account-hero-secondary">
                  <Dumbbell aria-hidden="true" />
                  {locale === "es" ? "Ir a entrenar" : "Start training"}
                </Link>
              </div>
            ) : null}
          </div>
          <div className="account-hero-art" aria-hidden="true">
            <div className="account-orbit account-orbit--one" />
            <div className="account-orbit account-orbit--two" />
            <div className="account-orb-core"><Dumbbell /></div>
            <span className="account-orb-spark account-orb-spark--one" />
            <span className="account-orb-spark account-orb-spark--two" />
          </div>
        </div>
      </section>

      {showClientNavigation ? (
        <nav className="container-x account-menu-nav" aria-label={locale === "es" ? "Menú principal de Mi cuenta" : "Main My account menu"}>
          <div className="account-menu-heading">
            <div>
              <p className="account-section-kicker">{locale === "es" ? "ACCESOS RÁPIDOS" : "QUICK ACCESS"}</p>
              <h2 className="account-menu-title">{locale === "es" ? "¿Qué necesitás hoy?" : "What do you need today?"}</h2>
            </div>
            <p className="account-menu-hint">{locale === "es" ? "Tocá una tarjeta para entrar" : "Tap a card to open it"}</p>
          </div>
          <div className="account-menu-grid">
            {accountSections.map(({ href, label, description, Icon }) => (
              <Link key={href} href={href} className="account-menu-card">
                <span className="account-menu-icon"><Icon aria-hidden="true" /></span>
                <span className="account-menu-copy">
                  <span className="account-menu-label">{label}</span>
                  <span className="account-menu-description">{description}</span>
                </span>
                <ArrowUpRight className="account-menu-arrow" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </nav>
      ) : null}

      {user && requiresMfaRole(user.role) && user.mfa !== "ok" && (
        <section className="container-x pt-8">
          <MfaSetup locale={locale} role={user.role ?? ""} initialState={user.mfa} />
        </section>
      )}

      {user && isStaffRole(user.role) ? (
        <section className="container-x account-flow account-state-card">
          <div className="account-state-icon"><Activity aria-hidden="true" /></div>
          <div>
            <p className="account-section-kicker">{locale === "es" ? "CUENTA DE PERSONAL" : "STAFF ACCOUNT"}</p>
            <h2 className="account-section-title">{locale === "es" ? "Tu espacio de trabajo" : "Your workspace"}</h2>
            <p className="account-section-copy">
              {locale === "es"
                ? `Tu cuenta es de personal, no de cliente: no tiene pase ni reservas.${user.role === "trainer" ? " Tus clientes asignados y su asistencia están en Mis clientes." : " Tu acceso está en el panel de gestión."}`
                : `This is a staff account, not a member account: it has no pass or bookings.${user.role === "trainer" ? " Your assigned clients and attendance are in My clients." : " Your tools are in the management panel."}`}
            </p>
            <ButtonLink href={`/${locale}${user.role === "trainer" ? "/panel/entrenador" : "/panel"}`} size="lg" className="mt-5">
              {user.role === "trainer" ? (locale === "es" ? "Ir a Mis clientes" : "Go to My clients") : (locale === "es" ? "Ir al panel" : "Open dashboard")}
            </ButtonLink>
          </div>
        </section>
      ) : ageError !== null ? (
        <section className="container-x account-flow account-state-card">
          <div className="account-state-icon"><Activity aria-hidden="true" /></div>
          <div>
            <p className="account-section-kicker">{locale === "es" ? "ESTADO DE LA CUENTA" : "ACCOUNT STATUS"}</p>
            <h2 className="account-section-title">{locale === "es" ? "No pudimos verificar tu edad" : "We could not verify your age"}</h2>
            <DataUnavailable locale={locale} code={ageError} />
          </div>
        </section>
      ) : ageStatus === "minor" ? (
        <section className="container-x account-flow account-state-card">
          <div className="account-state-icon"><Activity aria-hidden="true" /></div>
          <div>
            <p className="account-section-kicker">{locale === "es" ? "ESTADO DE LA CUENTA" : "ACCOUNT STATUS"}</p>
            <h2 className="account-section-title">{locale === "es" ? "Tu cuenta está activa" : "Your account is active"}</h2>
            <p className="account-section-copy">
              {locale === "es"
                ? "Esta cuenta es para mayores de 18 años. Mientras tanto no tenés acceso al pase, las reservas, el progreso, la asistencia ni la calculadora. Si tenés dudas, acercate al gimnasio."
                : "This account is for adults 18 and older. Until then, the pass, bookings, progress, attendance and calculator are unavailable. Please ask the gym if you have questions."}
            </p>
            <ButtonLink href={`/${locale}/mi-cuenta/ayuda`} variant="outline" size="md" className="mt-5">
              <CircleHelp className="size-4" aria-hidden="true" />
              {locale === "es" ? "Ver manual de ayuda" : "View help guide"}
            </ButtonLink>
          </div>
        </section>
      ) : (
        <div className="container-x account-flow">
          <ClientPass />

          <section className="account-dashboard-zone" aria-label={locale === "es" ? "Resumen de cuenta y reservas" : "Account and booking overview"}>
            <AccountDashboard
              initialBookings={bookings}
              plans={plans}
              accountPlan={user && assignedPlan ? { userId: user.id, ...assignedPlan } : null}
            />
          </section>

          <section id="entrenamiento" className="account-feature-card account-card-hover">
            <div className="account-feature-art" aria-hidden="true">
              <div className="account-feature-ring" />
              <Dumbbell className="account-feature-dumbbell" />
            </div>
            <div className="account-feature-copy">
              <p className="account-section-kicker">{locale === "es" ? "BIBLIOTECA INTERACTIVA" : "INTERACTIVE LIBRARY"}</p>
              <h2 className="account-section-title">{locale === "es" ? "Ejercicios y rutinas" : "Exercises and routines"}</h2>
              <p className="account-section-copy">
                {locale === "es"
                  ? "Seguí la rutina asignada por tu entrenador, registrá cada sesión y revisá pesos, repeticiones e historial. También podés explorar ejercicios y guardar favoritos."
                  : "Follow the routine assigned by your trainer, log each session, and review weights, reps and history. You can also explore exercises and save favorites."}
              </p>
            </div>
            <div className="account-feature-actions">
              <Link href={`/${locale}/mi-cuenta/ejercicios/rutina`} className="account-feature-action">
                {locale === "es" ? "Ir a mi entrenamiento" : "Go to my training"}
                <span aria-hidden="true">↗</span>
              </Link>
              <Link href={`/${locale}/mi-cuenta/ejercicios`} className="account-feature-action">
                {locale === "es" ? "Biblioteca" : "Library"}
                <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </section>

          <section className="account-data-zone" aria-label={locale === "es" ? "Seguimiento personal" : "Personal tracking"}>
            <div id="progreso" className="account-content-section">
              <div className="account-section-heading">
                <span className="account-section-icon"><Target aria-hidden="true" /></span>
                <div>
                  <p className="account-section-kicker">{locale === "es" ? "SEGUIMIENTO PERSONAL" : "PERSONAL TRACKING"}</p>
                  <h2 className="account-section-title">{locale === "es" ? "Tu progreso" : "Your progress"}</h2>
                </div>
                <span className="account-section-line" aria-hidden="true" />
              </div>
              {myProgress && myProgress.ok ? (
                <MyProgress data={myProgress.data} />
              ) : myProgress && !myProgress.ok ? (
                <p className="account-message-card">{locale === "es" ? "Tu progreso no se pudo cargar en este momento. Intentá de nuevo más tarde." : "Your progress could not be loaded right now. Please try again later."}</p>
              ) : null}
            </div>

            <div className="account-content-section">
              <div className="account-section-heading">
                <span className="account-section-icon"><CalendarDays aria-hidden="true" /></span>
                <div>
                  <p className="account-section-kicker">{locale === "es" ? "CONSTANCIA" : "CONSISTENCY"}</p>
                  <h2 className="account-section-title">{locale === "es" ? "Mi asistencia" : "My attendance"}</h2>
                </div>
                <span className="account-section-line" aria-hidden="true" />
              </div>
              {myAttendance && (myAttendance.ok ? (
                <AttendanceTable data={myAttendance.data} title={locale === "es" ? "Visitas registradas" : "Recorded visits"} />
              ) : (
                <p className="account-message-card">{locale === "es" ? "Tu asistencia no se pudo cargar en este momento. Intentá de nuevo más tarde." : "Your attendance could not be loaded right now. Please try again later."}</p>
              ))}
            </div>
          </section>

          {user && !isStaffRole(user.role) ? (
            <section id="nutricion" className="account-nutrition-panel">
              <div className="account-section-heading">
                <span className="account-section-icon"><Utensils aria-hidden="true" /></span>
                <div>
                  <p className="account-section-kicker">{locale === "es" ? "PLANIFICACIÓN Y BIENESTAR" : "PLANNING AND WELLNESS"}</p>
                  <h2 className="account-section-title">{locale === "es" ? "Tu plan nutricional y rutina" : "Your nutrition plan and routine"}</h2>
                  <p className="account-section-copy">{locale === "es" ? "Tu plan personalizado, sujeto a revisión del equipo cuando corresponda." : "Your personal plan, subject to staff review when needed."}</p>
                </div>
                <span className="account-section-line" aria-hidden="true" />
              </div>
              <NutritionCalculator mode="client" />
            </section>
          ) : null}
        </div>
      )}

      {showClientNavigation ? (
        <nav className="account-mobile-dock" aria-label={locale === "es" ? "Accesos del socio" : "Member shortcuts"}>
          <Link href="#mi-resumen" className="account-mobile-dock-link">
            <Home aria-hidden="true" />
            <span>{locale === "es" ? "Inicio" : "Home"}</span>
          </Link>
          <Link href="#carnet" className="account-mobile-dock-link">
            <IdCard aria-hidden="true" />
            <span>{locale === "es" ? "Carnet" : "Pass"}</span>
          </Link>
          <Link href="#reservas" className="account-mobile-dock-link">
            <CalendarDays aria-hidden="true" />
            <span>{locale === "es" ? "Clases" : "Classes"}</span>
          </Link>
          <Link href={`/${locale}/mi-cuenta/ejercicios/rutina`} className="account-mobile-dock-link">
            <Dumbbell aria-hidden="true" />
            <span>{locale === "es" ? "Rutina" : "Routine"}</span>
          </Link>
        </nav>
      ) : null}
    </main>
  );
}
