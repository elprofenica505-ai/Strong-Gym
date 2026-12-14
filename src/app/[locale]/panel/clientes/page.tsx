import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { canAccessPanel, isAdminRole } from "@/lib/auth/current-user";
import { getCurrentUser, getStaffProfiles } from "@/lib/data/queries";
import { readData } from "@/lib/data/read-result";
import { StaffDirectory } from "@/components/crm/staff-directory";
import { DEMO_MODE } from "@/lib/supabase/env";
import { ClientsPanel } from "@/components/crm/clients-panel";
import { FACE_ATTENDANCE_ENABLED } from "@/lib/face-attendance/feature";
export const metadata: Metadata = {
  title: "Clientes y recepción",
  robots: { index: false, follow: false },
};
export default async function ClientsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await getCurrentUser();
  if (!DEMO_MODE && !user) redirect(`/${locale}/ingresar`);
  if (!DEMO_MODE && !canAccessPanel(user))
    redirect(`/${locale}/mi-cuenta`);
  // El entrenador no ve la lista de clientes; sólo sus asignados en "Mis clientes".
  if (!DEMO_MODE && user?.role === "trainer") redirect(`/${locale}/panel/entrenador`);
  const sp = await searchParams;
  const rawQuery = sp?.q;
  const initialQuery = typeof rawQuery === "string" ? rawQuery.slice(0, 80) : "";
  const rawIntent = sp?.intent;
  const initialIntent = typeof rawIntent === "string" && ["sale", "new-sale", "checkin", "new"].includes(rawIntent)
    ? rawIntent as "sale" | "new-sale" | "checkin" | "new"
    : "manage";
  const staff = DEMO_MODE ? { ok: true as const, data: [] } : await readData(() => getStaffProfiles());
  const staffRows = staff.ok ? staff.data : [];
  return (
    <ClientsPanel
      key={initialIntent}
      initialIntent={initialIntent}
      isAdmin={isAdminRole(user?.role)}
      isDemo={DEMO_MODE}
      faceAttendanceEnabled={FACE_ATTENDANCE_ENABLED && !DEMO_MODE}
      initialQuery={initialQuery}
      staffIds={staffRows.map((p) => p.id)}
      staffDirectory={
        <div className="pb-4">
          <StaffDirectory staff={staffRows} />
        </div>
      }
    />
  );
}
