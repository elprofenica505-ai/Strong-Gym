import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { isAdminRole } from "@/lib/auth/current-user";
import { TrainerAccessManager } from "@/components/admin/trainer-access-manager";
import { CashierPermissionsToggles } from "@/components/admin/cashier-permissions-toggles";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { readData } from "@/lib/data/read-result";
import {
  getAssignableClients,
  getCashierPermissionsAdmin,
  getCurrentUser,
  getProfilesForRoles,
  getTrainerAccessAdmin,
} from "@/lib/data/queries";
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
  const cashierPermissions = DEMO_MODE ? null : await readData(() => getCashierPermissionsAdmin());
  const staffResult = DEMO_MODE ? null : await readData(() => getProfilesForRoles());
  const trainers =
    staffResult && staffResult.ok
      ? staffResult.data
          .filter((p) => p.role === "trainer")
          .map((p) => ({ id: p.id, fullName: p.fullName || "Sin nombre" }))
      : [];
  const clientsResult = DEMO_MODE ? null : await readData(() => getAssignableClients());
  const clients = clientsResult && clientsResult.ok ? clientsResult.data : [];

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
            subtitle="Aprobá el acceso, confirmá el servicio contratado y definí el turno laboral. La rutina, las metas y las medidas tienen permisos independientes por socio."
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
              <section aria-labelledby="permisos-caja">
                <div className="mb-4">
                  <h2 id="permisos-caja" className="text-[1.0625rem] font-semibold text-ink">
                    Permisos de caja
                  </h2>
                  <p className="text-[0.875rem] leading-relaxed text-fog">
                    Qué ve y qué hace el cajero. Administración no depende de estos
                    interruptores.
                  </p>
                </div>
                {cashierPermissions && cashierPermissions.ok ? (
                  <CashierPermissionsToggles initialPermissions={cashierPermissions.data} />
                ) : cashierPermissions && !cashierPermissions.ok ? (
                  <DataUnavailable locale={locale} code={cashierPermissions.code} />
                ) : null}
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
                />
              </section>
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
