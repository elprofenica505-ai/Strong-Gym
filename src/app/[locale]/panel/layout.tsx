import type { ReactNode } from "react";
import { PanelNav } from "@/components/admin/panel-nav";
import { PanelBottomNav } from "@/components/admin/panel-bottom-nav";
import { ContingencyPendingBanner } from "@/components/contingency/pending-banner";
import { visibleModules } from "@/lib/admin/modules";
import { getCurrentUser } from "@/lib/data/queries";
import { DEMO_MODE } from "@/lib/supabase/env";

/**
 * Cáscara común de los módulos de gestión. Muestra sólo los módulos que el
 * rol puede usar. Cada página sigue validando el acceso por su cuenta.
 * En el celular la navegación principal es la barra inferior; el contenido
 * lleva padding para no quedar tapado por ella.
 */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const modules = visibleModules(user?.role, DEMO_MODE);
  const canUseContingency = modules.some((module) => module.id === "caja");
  return (
    <>
      <PanelNav modules={modules} />
      <ContingencyPendingBanner enabled={canUseContingency} />
      <div className="pb-24 print:pb-0 sm:pb-0">{children}</div>
      <PanelBottomNav modules={modules} />
    </>
  );
}
