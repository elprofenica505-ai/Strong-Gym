import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { VentasPanel } from "@/components/admin/ventas-panel";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Ventas online", robots: { index: false, follow: false } };
}

export default async function VentasPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");

  const user = await getCurrentUser();
  // Sólo personal financiero (admin/caja) con MFA verificado (AAL2) ve y confirma
  // ventas online: confirmar llama a RPCs que exigen aal2, así que sin MFA no se
  // entra (evita un panel que se ve pero no responde).
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }

  const dict = getDictionary(locale);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="display-lg text-ink">{dict.ventas.title}</h1>
        <p className="mt-2 text-fog">{dict.ventas.subtitle}</p>
      </header>
      <VentasPanel labels={dict.ventas} />
    </main>
  );
}
