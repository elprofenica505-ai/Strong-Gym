import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { visibleModules } from "@/lib/admin/modules";
import { getCurrentUser } from "@/lib/data/queries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { ModuleDirectory } from "@/components/admin/module-directory";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Ventas", robots: { index: false, follow: false } };
}

export default async function VentasInicioPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }
  const links = visibleModules(user?.role, DEMO_MODE).find((m) => m.id === "ventas")?.children ?? [];

  return (
    <ModuleDirectory
      eyebrow="Módulo · Ventas"
      title="Ventas y seguimiento"
      description="Elegí el recorrido según lo que necesitás: una venta presencial, una compra de producto sin ficha, un pedido online o el seguimiento de clientes interesados."
      locale={locale}
      links={links}
    />
  );
}
