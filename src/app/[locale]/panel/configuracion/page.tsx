import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminRole } from "@/lib/auth/current-user";
import { visibleModules } from "@/lib/admin/modules";
import { getCurrentUser } from "@/lib/data/queries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { ModuleDirectory } from "@/components/admin/module-directory";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Configuración", robots: { index: false, follow: false } };
}

export default async function ConfiguracionPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();
  if (!DEMO_MODE && !isAdminRole(user?.role)) redirect(`/${locale}/panel`);
  const links = visibleModules("admin", DEMO_MODE).find((m) => m.id === "configuracion")?.children ?? [];

  return (
    <ModuleDirectory
      eyebrow="Módulo · Configuración"
      title="Catálogo y tarifas"
      description="Configurá las disciplinas, planes, precios y categorías que utiliza el gimnasio."
      locale={locale}
      links={links}
    />
  );
}
