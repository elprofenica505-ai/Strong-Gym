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
  return { title: "Equipo", robots: { index: false, follow: false } };
}

export default async function EquipoPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();
  if (!DEMO_MODE && !isAdminRole(user?.role)) redirect(`/${locale}/panel`);
  const links = visibleModules("admin", DEMO_MODE).find((m) => m.id === "equipo")?.children ?? [];

  return (
    <ModuleDirectory
      eyebrow="Módulo · Equipo"
      title="Personas y accesos"
      description="Administrá quién forma parte del equipo, sus roles, los entrenadores y las asignaciones de clientes."
      locale={locale}
      links={links}
    />
  );
}
