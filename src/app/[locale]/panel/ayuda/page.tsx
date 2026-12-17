import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { ManualDeckViewer } from "@/components/manuals/manual-deck-viewer";
import { isLocale } from "@/i18n/config";
import { canAccessPanel, isAdminRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import {
  availableManualRoles,
  getManualDeck,
  PUBLISHED_MANUAL_ROLES,
  type ManualRole,
} from "@/lib/manuals";
import { DEMO_MODE } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Ayuda y manuales",
    robots: { index: false, follow: false },
  };
}

const STEPS = [
  {
    n: 1,
    title: "Recibí los datos del dueño",
    body: (
      <>
        <p>
          El dueño te puede pasar los datos de tres formas. Cualquiera funciona:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>En papel o por WhatsApp</strong> (fotos de planillas,
            mensajes, audios).
          </li>
          <li>
            <strong>En un Excel / CSV</strong> — el dueño abre su planilla y te
            la manda.
          </li>
          <li>
            <strong>Dictándotelos</strong> — él te dice los datos y vos los
            cargás.
          </li>
        </ul>
        <p className="mt-2">
          Los datos típicos que necesitás:{" "}
          <strong>nombre, email, teléfono, plan</strong>. Opcionales pero
          útiles: fecha de nacimiento, contacto de emergencia, notas médicas.
        </p>
      </>
    ),
    icon: FileSpreadsheet,
  },
  {
    n: 2,
    title: "Armá la planilla",
    body: (
      <>
        <p>
          Si los datos están en papel o en audio, armá una{" "}
          <strong>planilla de Google Sheets</strong>
          (es gratis, no necesitás Excel). Poné una columna por dato y un
          cliente por fila.
        </p>
        <p className="mt-2">
          Si los datos ya están en Excel, pasalos a Google Sheets (o exportá
          como CSV directamente).
        </p>
        <p className="mt-2">
          La columna mínima es <code>fullName</code>. Correo y teléfono son
          opcionales. El resto es opcional y podés dejarlo vacío.
        </p>
        <p className="mt-2 text-fog">
          En la sección{" "}
          <Link href="." className="text-brand-300 underline">
            Importar clientes
          </Link>{" "}
          podés bajar una plantilla de ejemplo con todas las columnas.
        </p>
      </>
    ),
    icon: FileSpreadsheet,
  },
  {
    n: 3,
    title: "Exportá a CSV",
    body: (
      <>
        <p>
          En Google Sheets:{" "}
          <strong>
            Archivo → Descargar → Valores separados por comas (.csv)
          </strong>
          . En Excel:{" "}
          <strong>Archivo → Guardar como → CSV (separado por comas)</strong>.
        </p>
        <p className="mt-2">
          Te queda un archivo <code>.csv</code> en tu computadora. Ese es el
          archivo que subís al sistema.
        </p>
      </>
    ),
    icon: Upload,
  },
  {
    n: 4,
    title: "Importá el archivo",
    body: (
      <>
        <p>
          Andá a <strong>Panel → Herramientas → Importar clientes</strong>, tocá
          el botón para elegir el archivo y revisá la vista previa. Cuando esté
          bien, tocá <strong>Importar</strong>.
        </p>
        <p className="mt-2">
          El sistema te dice cuántos cargó bien y cuántos saltó (por email
          duplicado, datos incompletos, etc.).
        </p>
        <p className="mt-2 text-fog">
          <strong>Importante</strong>: este paso crea fichas CRM independientes,
          pero <strong>no crea la cuenta de login</strong>. Sólo si quiere una
          cuenta web, el cliente debe entrar al sitio y registrarse. Por
          seguridad, no se vinculan fichas por coincidencia de correo: la
          vinculación posterior de una ficha de recepción requiere revisión
          administrativa.
        </p>
      </>
    ),
    icon: Upload,
  },
  {
    n: 5,
    title: "Prepará la entrega antes de limpiar",
    body: (
      <>
        <p>
          Primero hay que terminar y probar los módulos con los datos de
          ejemplo, obtener la aprobación del dueño y verificar su acceso de
          administrador.
        </p>
        <p>
          Después: respaldo, revisión de relaciones y saldos por moneda, y SQL
          de limpieza aprobado dentro de una transacción. Sólo entonces se
          cargan los datos reales y saldos iniciales.
        </p>
        <p>
          El borrado automático anterior fue retirado por seguridad. No borres
          por correo, prefijo o ID: esas coincidencias no demuestran que un
          registro siga siendo ficticio.
        </p>
      </>
    ),
    icon: Trash2,
  },
  {
    n: 6,
    title: "Cargá los coaches reales",
    body: (
      <>
        <p>
          El retiro de entrenadores de ejemplo debe revisar también sus horarios
          y reservas. Cuando estén confirmados los datos reales, se puede
          preparar su carga desde SQL. Este es sólo un ejemplo de formato:
        </p>
        <pre className="mt-2 overflow-x-auto rounded-xl border border-line bg-night-3 p-3 text-[0.75rem] text-fog">
          {`insert into public.coaches
  (id, slug, name, role_es, role_en, bio_es, bio_en,
   specialties, initials, color, sort_order, is_active)
values
  ('coa_xx', 'nombre', 'Nombre Apellido',
   'Head Coach', 'Head Coach',
   'Bio en español', 'Bio in English',
   array['boxeo','pesas'], 'NA', '#d81a22', 1, true);`}
        </pre>
        <p className="mt-2 text-fog">
          O pedime ayuda acá mismo y lo armamos juntos.
        </p>
      </>
    ),
    icon: Database,
  },
  {
    n: 7,
    title: "Verificá antes de usar datos reales",
    body: (
      <>
        <p>
          La entrega no se valida sólo porque abran las pantallas. Hay que
          comprobar:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Cobros y gastos persistidos, comprobantes internos, permisos e
            idempotencia.
          </li>
          <li>
            Deudas y créditos en córdobas (NIO), con vencimientos
            conocidos.
          </li>
          <li>
            Reportes y exportaciones conciliados con movimientos y cuentas.
          </li>
          <li>
            Entradas manuales y reservas; una cuenta web sólo si el cliente la
            necesita.
          </li>
        </ul>
      </>
    ),
    icon: CheckCircle2,
  },
];

const IMPORT_TAB = "carga-datos";

const ROLE_TAB_LABEL: Record<ManualRole, string> = {
  caja: "Manual de caja",
  cliente: "Manual de cliente",
  entrenador: "Manual de entrenador",
  administrador: "Manual de administrador",
};

function DataImportGuide() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="display-lg text-[1.45rem] sm:text-[1.85rem]">
          Guía para cargar datos
        </h2>
        <p className="mt-2 max-w-2xl text-[0.875rem] leading-relaxed text-fog">
          Cómo cargar los datos reales del gimnasio cuando el dueño te los pase,
          y cómo limpiar los datos de ejemplo.
        </p>
      </div>

      <ol className="space-y-4">
        {STEPS.map(({ n, title, body, icon: Icon }) => (
          <li
            key={n}
            className="grid min-w-0 gap-4 rounded-2xl border border-line bg-card p-5 sm:grid-cols-[auto,minmax(0,1fr)] sm:items-start"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-onbrand">
                <Icon className="size-5" />
              </span>
              <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-fog sm:hidden">
                Paso {n}
              </span>
            </div>
            <div className="min-w-0 break-words [overflow-wrap:anywhere]">
              <p className="hidden text-[0.6875rem] font-semibold uppercase tracking-wider text-fog sm:block">
                Paso {n}
              </p>
              <h2 className="mt-0.5 text-[1.0625rem] font-semibold text-ink">
                {title}
              </h2>
              <div className="mt-2 min-w-0 text-[0.875rem] leading-relaxed text-mist [overflow-wrap:anywhere] [&_p+p]:mt-2 [&_ul]:mt-2 [&_code]:break-all [&_pre]:max-w-full [&_pre]:whitespace-pre-wrap [&_pre]:break-words [&_ul]:pl-5">
                {body}
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="rounded-2xl border border-brand/30 bg-brand-soft p-5 text-[0.875rem] text-brand-300">
        <p className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Respaldá y revisá antes de cambiar datos.</strong> Una carga
            o limpieza puede afectar relaciones y saldos. No vuelvas a ejecutar
            instaladores o seeds como forma de recuperar datos: prepará la
            recuperación desde un respaldo y verificá sus resultados.
          </span>
        </p>
      </div>

      <div className="rounded-2xl border border-alert/30 bg-alert/[0.06] p-5 text-[0.875rem] text-mist">
        <p className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-alert" />
          <span>
            <strong>Si te trabás en cualquier paso</strong>, abrí una sesión
            nueva de chat conmigo y contame: &quot;estoy en el paso N de la
            guía, no me anda X&quot;. Te ayudo.
          </span>
        </p>
      </div>
    </div>
  );
}

export default async function AyudaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ seccion?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");

  const user = DEMO_MODE ? null : await getCurrentUser();
  if (!DEMO_MODE) {
    if (!user) redirect(`/${locale}/ingresar`);
    if (!canAccessPanel(user)) redirect(`/${locale}/mi-cuenta`);
  }

  const isAdmin = DEMO_MODE || isAdminRole(user?.role);
  const allowedRoles = availableManualRoles(user, PUBLISHED_MANUAL_ROLES, DEMO_MODE);

  if (!isAdmin && allowedRoles.length === 0) {
    if (user?.role === "trainer") redirect(`/${locale}/panel/entrenador`);
    redirect(`/${locale}/panel`);
  }

  const { seccion } = await searchParams;
  const requested = typeof seccion === "string" ? seccion.trim().toLowerCase() : "";
  const defaultSection = allowedRoles[0] ?? IMPORT_TAB;
  const activeSection =
    requested === IMPORT_TAB && isAdmin
      ? IMPORT_TAB
      : (allowedRoles as string[]).includes(requested)
        ? requested
        : defaultSection;

  const activeDeck =
    activeSection === IMPORT_TAB
      ? null
      : getManualDeck(activeSection as ManualRole);

  const isTrainer = !DEMO_MODE && user?.role === "trainer";
  const backHref = isTrainer ? `/${locale}/panel/entrenador` : `/${locale}/panel`;
  const backLabel = isTrainer ? "Volver a Mis clientes" : "Volver al panel";
  const showTabs = isAdmin || allowedRoles.length > 1;

  return (
    <div className="container-x min-w-0 space-y-6 py-6 sm:py-8">
      <header className="space-y-2">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-[0.75rem] text-fog transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {backLabel}
        </Link>
        <h1 className="display-xl text-[1.75rem] sm:text-[2.25rem]">
          {isAdmin ? "Ayuda y manuales" : (activeDeck?.shortTitle ?? "Manual de uso")}
        </h1>
        <p className="max-w-2xl text-[0.875rem] leading-relaxed text-fog">
          {isAdmin
            ? "Manuales operativos por rol con capturas reales y guía de carga inicial de datos."
            : isTrainer
              ? "Consultá los pasos para gestionar tus clientes asignados o descargá la presentación."
              : "Consultá los pasos de tu turno en pantalla o descargá la presentación para tenerla a mano."}
        </p>
      </header>

      {showTabs ? (
        <nav aria-label="Secciones de ayuda" className="flex flex-wrap gap-2">
          {allowedRoles.map((role) => {
            const active = activeSection === role;
            return (
              <Link
                key={role}
                href={`/${locale}/panel/ayuda?seccion=${role}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[0.8125rem] font-semibold transition-colors",
                  active
                    ? "border-brand bg-brand text-onbrand"
                    : "border-line bg-card text-mist hover:border-brand/60 hover:text-ink",
                )}
              >
                <BookOpen className="size-4" aria-hidden="true" />
                {ROLE_TAB_LABEL[role]}
              </Link>
            );
          })}
          {isAdmin ? (
            <Link
              href={`/${locale}/panel/ayuda?seccion=${IMPORT_TAB}`}
              aria-current={activeSection === IMPORT_TAB ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[0.8125rem] font-semibold transition-colors",
                activeSection === IMPORT_TAB
                  ? "border-brand bg-brand text-onbrand"
                  : "border-line bg-card text-mist hover:border-brand/60 hover:text-ink",
              )}
            >
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              Carga de datos
            </Link>
          ) : null}
        </nav>
      ) : null}

      {activeSection === IMPORT_TAB && isAdmin ? (
        <DataImportGuide />
      ) : activeDeck ? (
        <ManualDeckViewer
          key={activeDeck.role}
          deck={activeDeck}
          downloadHref={`/api/manuals/${activeDeck.role}`}
        />
      ) : null}
    </div>
  );
}
