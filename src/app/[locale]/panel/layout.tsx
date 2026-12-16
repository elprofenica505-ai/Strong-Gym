import type { ReactNode } from "react";
import { PanelNav } from "@/components/admin/panel-nav";
import { PanelBottomNav } from "@/components/admin/panel-bottom-nav";
import { ContingencyPendingBanner } from "@/components/contingency/pending-banner";
import { visibleModules } from "@/lib/admin/modules";
import { getCashierPermissions, getCurrentUser } from "@/lib/data/queries";
import { CASHIER_PERMISSIONS_OFF } from "@/lib/finance/cashier-permissions";
import { DEMO_MODE } from "@/lib/supabase/env";

/**
 * Cáscara común de los módulos de gestión. Muestra sólo los módulos que el
 * rol puede usar. Cada página sigue validando el acceso por su cuenta.
 * En el celular la navegación principal es la barra inferior; el contenido
 * lleva padding para no quedar tapado por ella.
 */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const isCashier = !DEMO_MODE && user?.role === "cashier";
  const cashierPermissions = isCashier
    ? user.mfa === "ok"
      ? await getCashierPermissions().catch(() => CASHIER_PERMISSIONS_OFF)
      : CASHIER_PERMISSIONS_OFF
    : undefined;
  const modules = visibleModules(user?.role, DEMO_MODE, cashierPermissions);
  const canUseContingency = modules.some((module) => module.id === "caja");
  return (
    <>
      <PanelNav modules={modules} />
      <ContingencyPendingBanner enabled={canUseContingency} />
      <div className={isCashier ? "pb-28 print:pb-0 sm:pb-0" : "pb-24 print:pb-0 sm:pb-0"}>{children}</div>
      <PanelBottomNav modules={modules} role={DEMO_MODE ? undefined : user?.role} />
    </>
  );
}
