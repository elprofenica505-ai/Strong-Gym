import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { isLocale } from "@/i18n/config";
import { getCurrentUser, getPlans } from "@/lib/data/queries";
import { formatMoney } from "@/lib/finance/format-money";
import { DEMO_MODE } from "@/lib/supabase/env";
import { BackLink } from "@/components/ui/back-link";
import { ContingencyNotebook } from "@/components/contingency/contingency-notebook";
import type { ReferencePlan } from "@/components/contingency/printable-sheet";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contingencia (sin internet)",
  robots: { index: false, follow: false },
};

export default async function ContingenciaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");
  const isDemo = DEMO_MODE;
  const user = await getCurrentUser();

  if (!isDemo && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }

  let plans: ReferencePlan[] = [];
  try {
    const active = await getPlans();
    plans = active
      .filter((plan) => plan.price_nio !== null && plan.price_nio !== undefined)
      .map((plan) => ({
        name: locale === "en" ? plan.name_en : plan.name_es,
        amount: Number(plan.price_nio),
      }))
      .filter((plan) => Number.isFinite(plan.amount) && plan.amount > 0)
      .map((plan) => ({
        name: plan.name,
        priceLabel: formatMoney(plan.amount, "NIO"),
      }));
  } catch {
    // No impedir abrir la libreta local si falla la lectura de tarifas.
    plans = [];
  }

  const isEn = locale === "en";
  return (
    <div className="container-x min-w-0 space-y-6 py-6 print:p-0">
      <div className="space-y-3 print:hidden">
        <BackLink href={`/${locale}/panel/caja`} hint={isEn ? "Cash" : "Caja"} />
        <div>
          <span className="eyebrow">
            <span className="h-px w-6 bg-brand" aria-hidden="true" />
            {isEn ? "Panel · Cash · Contingency" : "Panel · Caja · Contingencia"}
          </span>
          <h1 className="display-xl mt-3 text-[1.75rem] sm:text-[2.25rem]">
            {isEn ? "Offline emergency notepad & sheet" : "Respaldo sin internet"}
          </h1>
          <p className="mt-2 max-w-2xl text-[0.875rem] leading-relaxed text-fog">
            {isEn
              ? "Review notes recorded on this device during an outage, or print a blank paper sheet to keep at the front desk."
              : "Revisá las anotaciones guardadas en este dispositivo durante un corte de internet, o imprimí la hoja de papel para tenerla en recepción."}
          </p>
        </div>
      </div>

      <ContingencyNotebook variant="panel" locale={locale} plans={plans} />
    </div>
  );
}
