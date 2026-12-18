import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { isAdminRole } from "@/lib/auth/current-user";
import { TrainerAccessManager } from "@/components/admin/trainer-access-manager";
import { TrainerShiftControl } from "@/components/admin/trainer-shift-control";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { readData } from "@/lib/data/read-result";
import {
  getAssignableClients,
  getCurrentUser,
  getProfilesForRoles,
  getTrainerAccessAdmin,
} from "@/lib/data/queries";
import { getTrainerShiftControlAdmin } from "@/lib/trainers/shift-control-server";
import { isLocale, type Locale } from "@/i18n/config";
import { SectionHeading } from "@/components/ui/section";
import { DEMO_MODE } from "@/lib/supabase/env";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Entrenadores y accesos", robots: { index: false, follow: false } };
}

export default async function EntrenadoresAccesoPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();

  if (!DEMO_MODE && (!isAdminRole(user?.role) || user?.mfa !== "ok")) {
    redirect(`/${locale}/panel`);
  }

  const result = DEMO_MODE ? null : await readData(() => getTrainerAccessAdmin());
  const staffResult = DEMO_MODE ? null : await readData(() => getProfilesForRoles());
  const trainers =
    staffResult && staffResult.ok
      ? staffResult.data
          .filter((p) => p.role === "trainer")
          .map((p) => ({ id: p.id, fullName: p.fullName || "Sin nombre" }))
      : [];
  const clientsResult = DEMO_MODE ? null : await readData(() => getAssignableClients());
  const clients = clientsResult && clientsResult.ok ? clientsResult.data : [];
  const shiftControlResult = DEMO_MODE ? null : await readData(() => getTrainerShiftControlAdmin());
  const shiftControl = shiftControlResult && shiftControlResult.ok ? shiftControlResult.data : null;

  return (
    <>
      <section className="relative overflow-hidden border-b border-brand/25 bg-cloud pt-10 pb-8 sm:pt-12 sm:pb-10">
        <div className="container-x relative">
          <Link
            href={`/${locale}/panel/administracion`}
            className="mb-5 inline-grid size-10 place-items-center rounded-full border border-line text-mist hover:border-brand hover:text-ink"
            aria-label="Volver a Administración"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <SectionHeading
            eyebrow="Administración · Entrenadores"
            title="Entrenadores y accesos"
            subtitle="En piso, todos los entrenadores ven a los socios activos (solo lectura y toma de medidas, sin contacto ni dinero). Aquí activás a los socios personalizados y controlás los turnos."
          />
        </div>
      </section>
      <section className="py-8 sm:py-10">
        <div className="container-x">
          {DEMO_MODE ? (
            <p className="rounded-xl border border-brand/30 bg-brand/[0.06] px-4 py-3 text-[0.8125rem] text-mist">
              Modo demo: los accesos de entrenadores requieren Supabase conectado.
            </p>
          ) : result && !result.ok ? (
            <DataUnavailable locale={locale} code={result.code} />
          ) : result && result.ok ? (
            <div className="flex flex-col gap-10">
              <section
                aria-labelledby="permisos-caja"
                className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <h2 id="permisos-caja" className="text-[1rem] font-semibold text-ink">
                    Permisos de caja
                  </h2>
                  <p className="mt-1 text-[0.8125rem] leading-relaxed text-fog">
                    Los 7 interruptores de caja ahora se administran junto con los roles en Personal y roles.
                  </p>
                </div>
                <Link
                  href={`/${locale}/panel/administracion/roles#permisos-caja`}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-brand/40 bg-brand/10 px-4 text-[0.8125rem] font-semibold text-brand-300 transition-colors hover:border-brand hover:bg-brand/15"
                >
                  Abrir en Personal y roles →
                </Link>
              </section>
              <section aria-labelledby="accesos-entrenadores">
                <div className="mb-4">
                  <h2 id="accesos-entrenadores" className="text-[1.0625rem] font-semibold text-ink">
                    Acceso de entrenadores
                  </h2>
                  <p className="text-[0.875rem] leading-relaxed text-fog">
                    Pedidos de los entrenadores y aprobación de quién ve cada
                    cliente. Sólo vos aprobás; caja registra pedidos.
                  </p>
                </div>
                <TrainerAccessManager
                  initialEnabled={result.data.enabled}
                  initialRequests={result.data.requests}
                  trainers={trainers}
                  clients={clients}
                  personalTraining={result.data.personalTraining}
                  trainerShifts={result.data.trainerShifts}
                  clientPatterns={shiftControl?.clientPatterns30d}
                  shiftSettings={shiftControl?.settings}
                />
              </section>
              {shiftControl ? (
                <section aria-labelledby="control-turnos">
                  <div className="mb-4">
                    <h2 id="control-turnos" className="text-[1.0625rem] font-semibold text-ink">
                      Control de turnos personalizados
                    </h2>
                    <p className="text-[0.875rem] leading-relaxed text-fog">
                      El socio personalizado siempre puede entrar en cualquier horario. Aquí definís
                      los cortes de mañana y tarde, excepciones puntuales y revisás el termómetro del mes.
                    </p>
                  </div>
                  <TrainerShiftControl initial={shiftControl} trainers={trainers} />
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
