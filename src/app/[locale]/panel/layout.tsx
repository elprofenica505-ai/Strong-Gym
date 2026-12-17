import type { ReactNode } from "react";
import { CashierShiftGate } from "@/components/admin/cashier-shift-gate";
import { OperationalAlertsBanner } from "@/components/admin/operational-alerts-banner";
import { PanelNav } from "@/components/admin/panel-nav";
import { PanelBottomNav } from "@/components/admin/panel-bottom-nav";
import { ContingencyPendingBanner } from "@/components/contingency/pending-banner";
import { isLocale } from "@/i18n/config";
import { visibleModules } from "@/lib/admin/modules";
import { canManageFinance } from "@/lib/auth/current-user";
import {
  getCashSummary,
  getCashierPermissions,
  getCurrentUser,
} from "@/lib/data/queries";
import { CASHIER_PERMISSIONS_OFF } from "@/lib/finance/cashier-permissions";
import {
  formatManaguaTime,
  getManaguaClockParts,
} from "@/lib/finance/cashier-shift";
import { readFinance } from "@/lib/finance/read-result";
import { DEMO_MODE, isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Cáscara común de los módulos de gestión. Muestra sólo los módulos que el
 * rol puede usar. Para el rol Cajero con 2FA verificado exige tener su propio
 * turno abierto antes de mostrar cualquier pantalla de cobro o panel; si no
 * tiene turno abierto, muestra la pantalla de bienvenida neón con reloj e
 * inicio de turno directo. Administración y superadmin nunca se ven afectados.
 */
export default async function PanelLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();
  const isCashier = !DEMO_MODE && user?.role === "cashier";

  if (isCashier && user.mfa === "ok") {
    const summaryResult = await readFinance(() => getCashSummary());
    const initialClock = getManaguaClockParts(new Date(), locale);

    if (!summaryResult.ok) {
      return (
        <CashierShiftGate
          locale={locale}
          fullName={user.fullName}
          status="error"
          initialClock={initialClock}
          errorCode={summaryResult.code}
        />
      );
    }

    const openRegister = summaryResult.data.openRegister ?? null;
    if (!openRegister) {
      return (
        <CashierShiftGate
          locale={locale}
          fullName={user.fullName}
          status="closed"
          initialClock={initialClock}
        />
      );
    }

    if (openRegister.openedById && openRegister.openedById !== user.id) {
      return (
        <CashierShiftGate
          locale={locale}
          fullName={user.fullName}
          status="other_user"
          initialClock={initialClock}
          blockedByName={openRegister.openedByName ?? null}
          blockedOpenedAtLabel={formatManaguaTime(openRegister.openedAt, locale)}
        />
      );
    }
  }

  const cashierPermissions = isCashier
    ? user.mfa === "ok"
      ? await getCashierPermissions().catch(() => CASHIER_PERMISSIONS_OFF)
      : CASHIER_PERMISSIONS_OFF
    : undefined;
  const modules = visibleModules(user?.role, DEMO_MODE, cashierPermissions);
  const canUseContingency = modules.some((module) => module.id === "caja");
  // Solo Caja (con turno abierto, ya validado arriba) y Admin/Superadmin con 2FA.
  // Excluye entrenadores, socios, demo y cajeros fuera de turno.
  const canSeeOperationalAlerts =
    !DEMO_MODE && isSupabaseConfigured && canManageFinance(user);
  return (
    <>
      <OperationalAlertsBanner enabled={canSeeOperationalAlerts} />
      <PanelNav modules={modules} />
      <ContingencyPendingBanner enabled={canUseContingency} />
      <div className={isCashier ? "pb-28 print:pb-0 sm:pb-0" : "pb-24 print:pb-0 sm:pb-0"}>{children}</div>
      <PanelBottomNav modules={modules} role={DEMO_MODE ? undefined : user?.role} />
    </>
  );
}
