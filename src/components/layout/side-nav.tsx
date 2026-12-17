"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Dumbbell,
  Home,
  LayoutDashboard,
  LogOut,
  Mail,
  Tag,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useApp } from "@/components/providers/app-provider";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { ButtonLink } from "@/components/ui/button";
import { LinkPending } from "@/components/ui/link-pending";
import { canAccessPanel, roleLabel } from "@/lib/auth/current-user";
import { CASHIER_PERMISSIONS_OFF } from "@/lib/finance/cashier-permissions";
import { cn, initials } from "@/lib/utils";
import { activeModuleId, PANEL_NAV_GROUPS, visibleModules } from "@/lib/admin/modules";
import { PANEL_ICONS } from "@/components/admin/panel-nav";
import { DEMO_MODE } from "@/lib/supabase/env";
import { Logo } from "./logo";

type NavId = "home" | "schedule" | "classes" | "plans" | "team" | "contact" | "account";

/** Secciones del inicio y a qué opción del panel pertenecen. */
const SECTION_TO_NAV: { id: string; nav: NavId }[] = [
  { id: "por-que", nav: "classes" },
  { id: "clases", nav: "classes" },
  { id: "boxeo", nav: "classes" },
  { id: "tienda", nav: "classes" },
  { id: "planes", nav: "plans" },
  { id: "equipo", nav: "team" },
  { id: "contacto", nav: "contact" },
];

export function SideNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { dict, locale } = useDictionary();
  const localePrefix = `/${locale}`;
  const { user, isDemo, cashierPermissions, signOut, hydrated } = useApp();
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  /* Sección del inicio marcada, junto con la pantalla donde se marcó. */
  const [spy, setSpy] = useState<{ path: string; nav: NavId }>({ path: pathname, nav: "home" });
  const sectionNav: NavId = spy.path === pathname ? spy.nav : "home";
  const isHome = pathname === `/${locale}`;
  const inPanel = pathname.startsWith(`/${locale}/panel`);
  const isCashier = !isDemo && !DEMO_MODE && user?.role === "cashier";
  const panelModules = visibleModules(
    user?.role,
    DEMO_MODE,
    isCashier ? (cashierPermissions ?? CASHIER_PERMISSIONS_OFF) : undefined,
  );
  const relativePanelPath = pathname.startsWith(`/${locale}`)
    ? pathname.slice(locale.length + 1) || "/"
    : pathname;
  const activePanelModule = activeModuleId(
    `${relativePanelPath}?${searchParams.toString()}`,
    panelModules,
  );
  const panelRoute = `${pathname}?${searchParams.toString()}`;
  const [expandedPanel, setExpandedPanel] = useState<{ route: string; moduleId: string | null }>({
    route: panelRoute,
    moduleId: activePanelModule,
  });
  const expandedPanelModule = expandedPanel.route === panelRoute ? expandedPanel.moduleId : activePanelModule;
  const isPanel = inPanel;

  /* Al cambiar de pantalla se cierra el panel (en el celular). */
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  /* Scroll-spy del inicio: marca en rojo la sección que se está viendo. */
  useEffect(() => {
    if (!isHome) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const match = SECTION_TO_NAV.find((s) => s.id === entry.target.id);
          if (match) setSpy({ path: pathname, nav: match.nav });
        }
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );

    for (const { id } of SECTION_TO_NAV) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [isHome, pathname]);

  /* Bloquear el scroll de fondo con el panel abierto en el celular. */
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open ]);

  const active: NavId | null = pathname.startsWith(`/${locale}/horarios`)
    ? "schedule"
    : pathname.startsWith(`/${locale}/mi-cuenta`) && !pathname.startsWith(`/${locale}/mi-cuenta/ayuda`)
      ? "account"
      : isHome
        ? sectionNav
        : null;

  const links: { id: NavId; href: string; label: string; Icon: typeof Home }[] = [
    { id: "home", href: `/${locale}`, label: dict.nav.home, Icon: Home },
    { id: "schedule", href: `/${locale}/horarios`, label: dict.nav.schedule, Icon: CalendarDays },
    { id: "classes", href: `/${locale}#clases`, label: dict.nav.classes, Icon: Dumbbell },
    { id: "plans", href: `/${locale}#planes`, label: dict.nav.plans, Icon: Tag },
    { id: "team", href: `/${locale}#equipo`, label: dict.nav.coaches, Icon: Users },
    { id: "contact", href: `/${locale}#contacto`, label: dict.nav.contact, Icon: Mail },
    { id: "account", href: `/${locale}/mi-cuenta`, label: dict.nav.account, Icon: UserRound },
  ];

  const nav = (
    <>
      <div className="relative flex h-16 items-center justify-between px-5 sm:h-18 lg:h-20">
        <Logo locale={locale} name={dict.nav.home} tone="dark" />
        <button
          type="button"
          onClick={onClose}
          aria-label={dict.nav.close}
          className="grid size-10 place-items-center rounded-full border border-line bg-card text-ink lg:hidden"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        {isCashier && isPanel ? (
          <span
            className="pointer-events-none absolute inset-x-4 bottom-0 h-px bg-gradient-to-r from-[#d81a22]/70 via-brand/60 to-transparent"
            aria-hidden="true"
          />
        ) : null}
      </div>

      <nav
        className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-4 pt-2"
        aria-label={isPanel ? "Módulos de gestión" : dict.nav.menu}
      >
        {isPanel ? (
          <>
            {isCashier ? (
              <div className="mx-1 mb-2.5 rounded-2xl border border-brand/30 bg-gradient-to-br from-brand/16 via-brand-soft/65 to-transparent px-3.5 py-3 shadow-[inset_0_1px_0_rgba(252,224,150,0.2)]">
                <p className="inline-flex items-center gap-1.5 text-[0.65rem] font-bold tracking-[0.16em] text-brand-300 uppercase">
                  <span className="size-1.5 rounded-full bg-brand shadow-[0_0_8px_rgba(255,42,52,0.95)]" aria-hidden="true" />
                  {locale === "en" ? "Desk · Cashier" : "Mostrador · Caja"}
                </p>
                <p className="mt-0.5 text-xs text-mist">
                  {locale === "en" ? "Daily service and active shift." : "Atención diaria y turno activo."}
                </p>
              </div>
            ) : (
              <div className="px-4 pb-2 pt-1">
                <p className="text-[0.65rem] font-bold tracking-[0.16em] text-fog uppercase">Panel de gestión</p>
                <p className="mt-1 text-xs text-fog">Elegí un área; sus tareas aparecen debajo.</p>
              </div>
            )}
            {PANEL_NAV_GROUPS.map((group) => {
              const groupModules = panelModules.filter((module) => module.navGroup === group.id);
              if (!groupModules.length) return null;
              return (
                <section key={group.id} className="mb-2">
                  <h2 className="px-4 pb-1 text-[0.625rem] font-bold tracking-[0.13em] text-fog uppercase">
                    {group.label}
                  </h2>
                  <div className="space-y-1">
                    {groupModules.map((module) => {
                      const Icon = PANEL_ICONS[module.id];
                      const selectedModule = module.id === activePanelModule;
                      const expanded = expandedPanelModule === module.id;
                      return (
                        <div key={module.id} className="rounded-2xl">
                          <div className={cn(
                            "relative flex items-center gap-1 rounded-xl transition-colors",
                            selectedModule
                              ? isCashier
                                ? "border border-brand/25 bg-brand/[0.11] text-brand-300 shadow-[inset_0_1px_0_rgba(252,224,150,0.14)]"
                                : "bg-brand/10 text-brand-300"
                              : "border border-transparent text-mist hover:bg-cloud hover:text-ink",
                          )}>
                            {selectedModule && isCashier ? (
                              <span
                                className="pointer-events-none absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-brand shadow-[0_0_10px_rgba(255,42,52,0.95)]"
                                aria-hidden="true"
                              />
                            ) : null}
                            <Link
                              href={`${localePrefix}${module.href}`}
                              onClick={onClose}
                              aria-current={relativePanelPath === module.href ? "page" : undefined}
                              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-[0.875rem] font-semibold"
                            >
                              <Icon className="size-4.5 shrink-0" aria-hidden="true" />
                              <span className="min-w-0 flex-1">{module.label}</span>
                              <LinkPending label={`Abriendo ${module.label}…`} />
                            </Link>
                            {module.children.length > 0 ? (
                              <button
                                type="button"
                                aria-expanded={expanded}
                                aria-label={`${expanded ? "Ocultar" : "Mostrar"} tareas de ${module.label}`}
                                onClick={() => setExpandedPanel({ route: panelRoute, moduleId: expanded ? null : module.id })}
                                className="mr-1 grid size-9 shrink-0 place-items-center rounded-lg hover:bg-paper/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                              >
                                <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                          {expanded && module.children.length > 0 ? (
                            <ul className="ml-5 mt-1 space-y-0.5 border-l border-line pl-3">
                              {module.children.map((child) => {
                                const [childPath, childQuery] = child.href.split("?", 2);
                                const childActive =
                                  (relativePanelPath === childPath && (!childQuery || childQuery === searchParams.toString())) ||
                                  relativePanelPath.startsWith(childPath + "/");
                                return (
                                  <li key={child.id}>
                                    <Link
                                      href={`${localePrefix}${child.href}`}
                                      onClick={onClose}
                                      aria-current={childActive ? "page" : undefined}
                                      className={cn(
                                        "flex min-h-9 items-center rounded-lg px-3 text-[0.8rem] transition-colors",
                                        childActive ? "bg-brand/10 font-semibold text-brand-300" : "text-fog hover:bg-cloud hover:text-ink",
                                      )}
                                    >
                                      {child.label}
                                      <LinkPending label={`Abriendo ${child.label}…`} />
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </>
        ) : (
          <>
            {links.map(({ id, href, label, Icon }) => {
              const isActive = active === id;
              return (
                <Link
                  key={id}
                  href={href}
                  onClick={onClose}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-4 py-3 text-[0.9375rem] font-medium transition-colors",
                    isActive ? "bg-brand/10 text-brand-300" : "text-mist hover:bg-cloud hover:text-ink",
                  )}
                >
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
            {!canAccessPanel(user) && user?.role === "member" ? (
              <Link
                href={`${localePrefix}/mi-cuenta/ayuda`}
                onClick={onClose}
                aria-current={pathname.startsWith(`${localePrefix}/mi-cuenta/ayuda`) ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-4 py-3 text-[0.9375rem] font-medium transition-colors",
                  pathname.startsWith(`${localePrefix}/mi-cuenta/ayuda`) ? "bg-brand/10 text-brand-300" : "text-mist hover:bg-cloud hover:text-ink",
                )}
              >
                <CircleHelp className="size-5 shrink-0" aria-hidden="true" />
                {locale === "en" ? "Help" : "Ayuda"}
              </Link>
            ) : null}
            {canAccessPanel(user) ? (
              <Link href={`${localePrefix}/panel/clientes`} onClick={onClose} className="flex items-center gap-3 rounded-xl px-4 py-3 text-[0.9375rem] font-medium text-mist hover:bg-cloud hover:text-ink">
                <Users className="size-5" aria-hidden="true" />Clientes y recepción
              </Link>
            ) : null}
            {canAccessPanel(user) ? (
              <Link
                href={`${localePrefix}/panel`}
                onClick={onClose}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-4 py-3 text-[0.9375rem] font-medium transition-colors",
                  pathname.startsWith(`${localePrefix}/panel`) ? "bg-brand/10 text-brand-300" : "text-mist hover:bg-cloud hover:text-ink",
                )}
              >
                <LayoutDashboard className="size-5 shrink-0" aria-hidden="true" />
                {isCashier ? (locale === "en" ? "Cashier desk" : "Mostrador de caja") : dict.nav.admin}
              </Link>
            ) : null}
          </>
        )}
      </nav>

      {/* Usuario / ingreso, al pie del panel */}
      <div className="border-t border-line p-4">
        {!hydrated ? (
          <div className="h-14 animate-pulse rounded-xl border border-line bg-card" aria-hidden="true" />
        ) : user ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3 px-1">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-full bg-brand text-[0.75rem] font-bold text-onbrand",
                  isCashier && isPanel ? "ring-2 ring-brand/45 shadow-[0_0_20px_-4px_rgba(255,42,52,0.8)]" : "",
                )}
              >
                {initials(user.fullName)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[0.875rem] font-semibold text-ink">{user.fullName}</p>
                <p className="truncate text-[0.75rem] text-fog">
                  {isCashier && isPanel ? roleLabel(user.role, locale) : user.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void signOut();
                onClose();
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line bg-card text-[0.875rem] font-semibold text-mist transition-colors hover:border-brand/40 hover:text-ink"
            >
              <LogOut className="size-4" aria-hidden="true" />
              {dict.nav.logout}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <ButtonLink href={`/${locale}/ingresar`} variant="dark" size="md" onClick={onClose}>
              {dict.nav.login}
            </ButtonLink>
            <ButtonLink href={`/${locale}/registro`} variant="outline" size="md" onClick={onClose}>
              {dict.nav.register}
            </ButtonLink>
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Escritorio: fijo a la izquierda, siempre visible */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 hidden w-64 flex-col border-r border-line bg-paper lg:flex",
        isCashier && isPanel ? "cashier-sidebar" : "",
      )}>
        {nav}
      </aside>

      {/* Celular: oculto, se abre con el botón de menú */}
      <div
        className={cn("fixed inset-0 z-[60] lg:hidden", open ? "pointer-events-auto" : "pointer-events-none")}
        aria-hidden={!open}
      >
        <div
          className={cn(
            "absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity duration-300",
            open ? "opacity-100" : "opacity-0",
          )}
          onClick={onClose}
        />
        <aside
          className={cn(
            "absolute inset-y-0 left-0 flex w-full max-w-xs flex-col bg-paper shadow-2xl transition-transform duration-300 ease-out",
            isCashier && isPanel ? "cashier-sidebar border-r" : "",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          {nav}
        </aside>
      </div>
    </>
  );
}
