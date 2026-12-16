"use client";

import { useCallback, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/components/providers/app-provider";
import { SideNav } from "./side-nav";
import { SiteHeader } from "./site-header";
import { ArmWidget } from "@/components/arm/arm-widget";
import { DEMO_MODE } from "@/lib/supabase/env";

/**
 * Estructura general del sitio: panel lateral izquierdo fijo en la
 * computadora (por eso el contenido lleva `lg:pl-64`) y oculto en el
 * celular, donde se abre con el botón de menú de la barra superior.
 */
export function SiteShell({
  banner,
  children,
  footer,
  bookCtaEnabled = true,
}: {
  banner?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  bookCtaEnabled?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, isDemo } = useApp();
  // Dentro de los paneles del personal no se muestran el pie largo ni el botón de reserva.
  const pathname = usePathname() ?? "";
  const inPanel = /(^|\/)panel(\/|$)/.test(pathname);
  const panelTheme = inPanel && !isDemo && !DEMO_MODE && user?.role === "cashier" ? "cashier" : undefined;
  const openMenu = useCallback(() => setMenuOpen(true), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  return (
    <div data-panel-theme={panelTheme} className="contents">
      <SideNav open={menuOpen} onClose={closeMenu} />

      <div className="flex min-h-dvh min-w-0 max-w-full flex-col lg:pl-64">
        {banner}
        <SiteHeader
          onOpenMenu={openMenu}
          showBookCta={!inPanel && bookCtaEnabled}
          showSearch={inPanel}
        />
        <main id="contenido" className="relative min-w-0 flex-1">
          {children}
        </main>
        {inPanel ? null : footer}
      </div>

      {/* Asistente ARM: sólo en la web pública (el widget se oculta solo
          si el canal está apagado). */}
      {inPanel ? null : <ArmWidget />}
    </div>
  );
}
