"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { CalendarCheck, Menu, Search } from "lucide-react";
import { isOpenAt } from "@/config/site";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { useApp } from "@/components/providers/app-provider";
import { ButtonLink } from "@/components/ui/button";
import { roleLabel } from "@/lib/auth/current-user";
import { DEMO_MODE } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { CartButton } from "@/components/cart/cart-button";
import { InstallAppButton } from "./install-app-button";

/** La paleta de búsqueda sólo se descarga cuando se abre la primera vez. */
const PanelCommandPalette = dynamic(
  () => import("@/components/admin/panel-command-palette"),
  { ssr: false },
);

/**
 * Barra superior simplificada: la navegación vive en el panel lateral
 * (SideNav), así que acá sólo quedan el botón de menú del celular, el
 * logo (sólo en el celular, donde el panel está oculto), el estado
 * abierto/cerrado, la lupa del panel, el idioma y el acceso directo a reservar.
 */
export function SiteHeader({
  onOpenMenu,
  showBookCta = true,
  showSearch = false,
}: {
  onOpenMenu: () => void;
  showBookCta?: boolean;
  /** true dentro del panel: muestra la lupa y activa Ctrl/⌘+K. */
  showSearch?: boolean;
}) {
  const { dict, locale } = useDictionary();
  const { user, isDemo } = useApp();
  // El personal no reserva clases: no se muestra el botón de reserva en el encabezado.
  const staff = user?.role === "admin" || user?.role === "superadmin" || user?.role === "cashier" || user?.role === "trainer";
  const cashierInPanel = showSearch && !isDemo && !DEMO_MODE && user?.role === "cashier";
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [abierto, setAbierto] = useState<boolean | null>(null);

  /* ¿Está abierto ahora? Se calcula en el navegador para no quedar
     pegado al momento en que se generó la página. */
  useEffect(() => {
    const revisar = () => setAbierto(isOpenAt(new Date()));
    revisar();
    const id = window.setInterval(revisar, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      const max =
        document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(window.scrollY / max, 1) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Ctrl/⌘+K abre y cierra la paleta de búsqueda del panel.
  useEffect(() => {
    if (!showSearch) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSearch]);

  return (
    <>
    <header
      className={cn(
        "sticky top-0 z-40 border-b bg-paper/95 backdrop-blur-xl transition-all duration-300",
        scrolled
          ? "border-brand/30 shadow-[0_10px_30px_-24px_color-mix(in_srgb,var(--color-brand)_55%,transparent)]"
          : "border-line-soft",
      )}
    >
      {/* Barra de progreso de lectura: acompaña el scroll en toda la página */}
      <div
        className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-gradient-to-r from-brand via-brand-300 to-brand-300"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <div className="container-x">
        <div className="flex h-16 items-center justify-between gap-3 sm:h-18">
          <div className="flex items-center gap-2">
            {/* Botón de menú: abre el panel lateral en el celular */}
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label={dict.nav.menu}
              className="grid size-10 place-items-center rounded-full border border-line bg-card text-ink transition-colors hover:border-brand/40 lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>

            {/* En la computadora el logo ya está en el panel lateral */}
            <span className="lg:hidden">
              <Logo
                locale={locale}
                name={dict.nav.home}
                tone="dark"
                className="site-header-mobile-logo"
              />
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* El carrito es del cliente; en el panel (lo administra el
                personal) no aparece. En celular, donde el encabezado ya
                está lleno, se muestra desde sm+ para no desbordar. */}
            {!showSearch ? (
              <CartButton
                href={`/${locale}/carrito`}
                label={dict.cart.title}
                className="hidden sm:inline-flex"
              />
            ) : null}
            {abierto !== null ? (
              <span
                className={cn(
                  "hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.6875rem] font-semibold tracking-[0.08em] uppercase xl:inline-flex",
                  abierto
                    ? "border-ok/25 bg-ok/8 text-ok"
                    : "border-line bg-cloud text-fog",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    abierto ? "animate-pulse bg-ok" : "bg-fog",
                  )}
                  aria-hidden="true"
                />
                {abierto ? dict.contact.openNow : dict.contact.closedNow}
              </span>
            ) : null}

            {cashierInPanel ? (
              <span className="hidden items-center gap-1.5 rounded-full border border-brand/35 bg-brand-soft px-3 py-1.5 text-[0.6875rem] font-bold tracking-[0.1em] text-brand-300 uppercase sm:inline-flex">
                <span className="size-1.5 rounded-full bg-[#d81a22]" aria-hidden="true" />
                {roleLabel(user.role, locale)}
              </span>
            ) : null}

            {showSearch ? (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar en el panel"
                title="Buscar (Ctrl+K)"
                className="grid size-10 place-items-center rounded-full border border-line bg-card text-ink transition-colors hover:border-brand/40"
              >
                <Search className="size-5" aria-hidden="true" />
              </button>
            ) : null}

            <InstallAppButton />
            <LanguageSwitcher locale={locale} label={dict.nav.language} />

            {/* La visibilidad pertenece al contenedor: ButtonLink usa inline-flex
                y no debe competir con hidden dentro del mismo elemento. */}
            {showBookCta && !staff ? (
            <div className="hidden sm:block">
              <ButtonLink href={`/${locale}/horarios`} size="sm">
                <CalendarCheck className="size-4" aria-hidden="true" />
                {dict.cta.book}
              </ButtonLink>
            </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
    {showSearch && searchOpen ? (
      <PanelCommandPalette onClose={() => setSearchOpen(false)} />
    ) : null}
    </>
  );
}
