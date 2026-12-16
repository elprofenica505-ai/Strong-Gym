import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { isAdminRole } from "@/lib/auth/current-user";
import { CashierPermissionsToggles } from "@/components/admin/cashier-permissions-toggles";
import { RolesManager } from "@/components/admin/roles-manager";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { readData } from "@/lib/data/read-result";
import {
  getCashierPermissionsAdmin,
  getCurrentUser,
  getProfilesForRoles,
  getRoleChanges,
  getStaffAudit,
  getStaffMembers,
} from "@/lib/data/queries";
import { StaffAuditList } from "@/components/admin/staff-audit-list";
import { staffAuditItems } from "@/lib/admin/staff";
import { StaffManager } from "@/components/admin/staff-manager";
import { RoleAuditList } from "@/components/admin/role-audit-list";
import { roleAuditItems } from "@/lib/admin/role-audit";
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
  return { title: "Personal y roles", robots: { index: false, follow: false } };
}

export default async function RolesPage({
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

  const [result, cashierPermissions, audit, staff, staffLog] = DEMO_MODE
    ? [null, null, null, null, null]
    : await Promise.all([
        readData(() => getProfilesForRoles()),
        readData(() => getCashierPermissionsAdmin()),
        readData(() => getRoleChanges()),
        readData(() => getStaffMembers()),
        readData(() => getStaffAudit()),
      ]);
  const names = new Map((result && result.ok ? result.data : []).map((p) => [p.id, p.fullName] as const));
  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString("es-NI", { timeZone: "America/Managua", dateStyle: "short", timeStyle: "short" });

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
            eyebrow="Administración · Personal"
            title="Personal y roles"
            subtitle="Asigná caja, entrenador o administrador y definí qué puede ver caja. Cada cambio queda registrado."
          />
        </div>
      </section>
      <section className="py-8 sm:py-10">
        <div className="container-x">
          {DEMO_MODE ? (
            <p className="rounded-xl border border-brand/30 bg-brand/[0.06] px-4 py-3 text-[0.8125rem] text-mist">
              Modo demo: la asignación de roles requiere Supabase conectado.
            </p>
          ) : result && !result.ok ? (
            <DataUnavailable locale={locale} code={result.code} />
          ) : result && result.ok ? (
            <RolesManager profiles={result.data} currentUserId={user?.id ?? ""} />
          ) : null}
          {!DEMO_MODE ? (
            <section id="permisos-caja" aria-label="Permisos de caja" className="mt-10 scroll-mt-24">
              {cashierPermissions && cashierPermissions.ok ? (
                <CashierPermissionsToggles initialPermissions={cashierPermissions.data} />
              ) : cashierPermissions && !cashierPermissions.ok ? (
                <DataUnavailable locale={locale} code={cashierPermissions.code} />
              ) : null}
            </section>
          ) : null}
          {!DEMO_MODE && result && result.ok && staff && staff.ok ? (
            <StaffManager staff={staff.data} people={result.data} currentUserId={user?.id ?? ""} />
          ) : !DEMO_MODE && staff && !staff.ok ? (
            <div className="mt-8"><DataUnavailable locale={locale} code={staff.code} /></div>
          ) : null}
          {!DEMO_MODE && result && result.ok && staffLog && staffLog.ok ? (
            <StaffAuditList items={staffAuditItems(staffLog.data, names, formatDate)} />
          ) : null}
          {!DEMO_MODE && audit && audit.ok ? (
            <RoleAuditList items={roleAuditItems(audit.data, names, formatDate)} />
          ) : !DEMO_MODE && audit && !audit.ok ? (
            <div className="mt-8"><DataUnavailable locale={locale} code={audit.code} /></div>
          ) : null}
        </div>
      </section>
    </>
  );
}
