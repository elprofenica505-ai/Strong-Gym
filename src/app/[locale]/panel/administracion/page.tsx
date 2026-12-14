import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminRole } from "@/lib/auth/current-user";
import { PANEL_NAV_GROUPS, visibleModules } from "@/lib/admin/modules";
import { getCurrentUser } from "@/lib/data/queries";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/i18n/config";
import { SectionHeading } from "@/components/ui/section";
import { DEMO_MODE } from "@/lib/supabase/env";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Administración", robots: { index: false, follow: false } };
}

export default async function AdministracionPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "es";
  const dict = getDictionary(locale);
  const user = await getCurrentUser();

  if (!DEMO_MODE && !isAdminRole(user?.role)) redirect(`/${locale}/panel`);

  const modules = visibleModules(user?.role ?? "admin", DEMO_MODE).filter(
    (module) => module.navGroup === "equipo" || module.navGroup === "ayuda",
  );
  const groups = PANEL_NAV_GROUPS.filter((group) => group.id === "equipo" || group.id === "ayuda");

  return (
    <>
      <section className="relative overflow-hidden border-b border-brand/25 bg-cloud pt-10 pb-8 sm:pt-12 sm:pb-10">
        <div className="container-x relative">
          <SectionHeading
            eyebrow="Módulo · Administración"
            title="Equipo, configuración y herramientas"
            subtitle={dict.admin.subtitle}
          />
        </div>
      </section>
      <section className="py-8 sm:py-10">
        <div className="container-x space-y-8">
          {groups.map((group) => {
            const groupModules = modules.filter((module) => module.navGroup === group.id);
            if (!groupModules.length) return null;
            return (
              <section key={group.id}>
                <h2 className="mb-4 text-[1.0625rem] font-semibold text-ink">{group.label}</h2>
                <div className="grid gap-4 lg:grid-cols-2">
                  {groupModules.map((module) => (
                    <article key={module.id} className="rounded-2xl border border-line bg-card p-5">
                      <Link href={`/${locale}${module.href}`} className="text-base font-bold text-ink hover:text-brand-300">
                        {module.label} <span aria-hidden="true">→</span>
                      </Link>
                      <p className="mt-1 text-sm leading-relaxed text-fog">{module.description}</p>
                      {module.children.length ? (
                        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                          {module.children.map((child) => (
                            <li key={child.id}>
                              <Link
                                href={`/${locale}${child.href}`}
                                className="flex min-h-10 items-center rounded-xl border border-line bg-paper px-3 py-2 text-sm font-medium text-mist transition hover:border-brand/50 hover:text-ink"
                              >
                                {child.label} <span className="ml-auto text-brand-300" aria-hidden="true">↗</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </section>
    </>
  );
}
