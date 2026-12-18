import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TrainerClientsPanel } from "@/components/admin/trainer-clients-panel";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { SectionHeading } from "@/components/ui/section";
import { readData } from "@/lib/data/read-result";
import { getCurrentUser, getTrainerRequestEnabled } from "@/lib/data/queries";
import { getTrainerFloorRoster } from "@/lib/trainers/shift-control-server";
import { getManaguaDateParts } from "@/lib/trainers/shift-control";
import { isLocale, type Locale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Panel del entrenador", robots: { index: false, follow: false } };
}

export default async function EntrenadorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();

  if (!DEMO_MODE && user?.role !== "trainer") {
    redirect(`/${locale}/panel`);
  }

  const [floor, enabled] = DEMO_MODE
    ? [null, null]
    : await Promise.all([
        readData(() => getTrainerFloorRoster()),
        readData(() => getTrainerRequestEnabled()),
      ]);
  const todayLocal = getManaguaDateParts().localDay;

  return (
    <>
      <section className="relative overflow-hidden border-b border-brand/25 bg-cloud pt-10 pb-8 sm:pt-12 sm:pb-10">
        <div className="container-x relative">
          <SectionHeading
            eyebrow="Módulo · Entrenador"
            title="Panel del entrenador"
            subtitle="Acompañá a todos los socios activos en piso (revisión y toma de medidas) y gestioná aparte a tus socios personalizados."
          />
        </div>
      </section>
      <section className="py-8 sm:py-10">
        <div className="container-x">
          {DEMO_MODE ? (
            <p className="rounded-xl border border-brand/30 bg-brand/[0.06] px-4 py-3 text-[0.8125rem] text-mist">
              Modo demo: la lista de socios del entrenador requiere Supabase conectado.
            </p>
          ) : floor && !floor.ok ? (
            <DataUnavailable locale={locale} code={floor.code} />
          ) : enabled && !enabled.ok ? (
            <DataUnavailable locale={locale} code={enabled.code} />
          ) : floor && floor.ok && enabled && enabled.ok ? (
            <TrainerClientsPanel
              initialFloor={floor.data}
              todayLocal={todayLocal}
              searchEnabled={enabled.data}
              locale={locale}
            />
          ) : null}
        </div>
      </section>
    </>
  );
}
