"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, MoreHorizontal, X } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { PANEL_ICONS } from "@/components/admin/panel-nav";
import { LinkPending } from "@/components/ui/link-pending";
import {
  PANEL_NAV_GROUPS,
  activeModuleId,
  bottomNavRest,
  bottomNavTabs,
  type PanelModule,
  type PanelRole,
} from "@/lib/admin/modules";
import { cn } from "@/lib/utils";

interface PanelBadges {
  trainerRequests: number | null;
  unreadMessages: number | null;
  receivables: number | null;
}

/** Barra móvil: cuatro tareas frecuentes y un cajón jerárquico para el resto. */
export function PanelBottomNav({
  modules,
  role,
}: {
  modules: PanelModule[];
  role?: PanelRole;
}) {
  const { locale } = useDictionary();
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState<PanelBadges | null>(null);
  const isCashier = role === "cashier";
  const prefix = `/${locale}`;
  const relative = pathname.startsWith(prefix) ? pathname.slice(prefix.length) || "/" : pathname;
  const route = `${relative}?${searchParams.toString()}`;
  const tabs = bottomNavTabs(modules);
  const rest = bottomNavRest(modules, role);
  const activeId = activeModuleId(route, modules);
  const isMoreActive = rest.some((module) => module.id === activeId);
  const columns = rest.length ? tabs.length + 1 : tabs.length;

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch("/api/panel/badges", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: unknown) => {
          if (alive && data && typeof data === "object") setBadges(data as PanelBadges);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (tabs.length < 3) return null;

  const badgeText = (value: number | null | undefined) =>
    value && value > 0 ? (value > 99 ? "99+" : String(value)) : null;
  const badgeFor = (id: string) =>
    id === "ventas" ? badgeText(badges?.unreadMessages) : null;
  const moreBadge = badgeText(badges?.trainerRequests);
  const isCurrentChild = (href: string) => {
    const [childPath, childQuery] = href.split("?", 2);
    return relative === childPath && (!childQuery || childQuery === searchParams.toString());
  };

  return (
    <>
      <nav
        aria-label="Navegación rápida del panel"
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 print:hidden sm:hidden",
          isCashier
            ? "pointer-events-none px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
            : "border-t border-line bg-paper/95 shadow-[0_-12px_30px_-24px_rgba(0,0,0,0.75)] backdrop-blur-xl",
        )}
        style={isCashier ? undefined : { paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul
          className={cn(
            "grid",
            isCashier ? "cashier-dock pointer-events-auto rounded-[1.5rem] px-1 py-1" : "",
          )}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {tabs.map((module) => {
            const Icon = PANEL_ICONS[module.id];
            const active = module.id === activeId;
            return (
              <li key={module.id}>
                <Link
                  href={`${prefix}${module.href}`}
                  aria-label={module.label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-15 flex-col items-center justify-center gap-1 px-1 py-1.5 text-center text-[0.65rem] leading-tight font-bold transition-colors",
                    isCashier ? "rounded-2xl" : "",
                    active ? "text-brand-300" : "text-mist hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "grid place-items-center transition-colors",
                      isCashier ? "h-8 w-12 rounded-full" : "",
                      isCashier && active
                        ? "bg-brand/18 text-brand-300 shadow-[inset_0_1px_0_rgba(252,224,150,0.28)]"
                        : "",
                    )}
                  >
                    <Icon className={isCashier ? "size-4.5" : "size-5"} aria-hidden="true" />
                  </span>
                  <span className="max-w-full truncate">{module.shortLabel}</span>
                  {badgeFor(module.id) ? (
                    <span className="absolute right-2 top-1 min-w-4 rounded-full bg-alert px-1 text-center text-[0.55rem] leading-4 font-bold text-white" aria-hidden="true">
                      {badgeFor(module.id)}
                    </span>
                  ) : null}
                  {active && !isCashier ? <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-brand" aria-hidden="true" /> : null}
                  <LinkPending label={`Abriendo ${module.label}…`} />
                </Link>
              </li>
            );
          })}
          {rest.length > 0 ? (
            <li>
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-expanded={open}
                aria-label="Abrir más módulos"
                className={cn(
                  "relative flex min-h-15 w-full flex-col items-center justify-center gap-1 px-1 py-1.5 text-center text-[0.65rem] leading-tight font-bold transition-colors",
                  isCashier ? "rounded-2xl" : "",
                  isMoreActive ? "text-brand-300" : "text-mist hover:text-ink",
                )}
              >
                <span
                  className={cn(
                    "grid place-items-center transition-colors",
                    isCashier ? "h-8 w-12 rounded-full" : "",
                    isCashier && isMoreActive
                      ? "bg-brand/18 text-brand-300 shadow-[inset_0_1px_0_rgba(252,224,150,0.28)]"
                      : "",
                  )}
                >
                  <MoreHorizontal className={isCashier ? "size-4.5" : "size-5"} aria-hidden="true" />
                </span>
                <span>Más</span>
                {moreBadge ? <span className="absolute right-2 top-1 min-w-4 rounded-full bg-alert px-1 text-center text-[0.55rem] leading-4 font-bold text-white" aria-hidden="true">{moreBadge}</span> : null}
                {isMoreActive && !isCashier ? <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-brand" aria-hidden="true" /> : null}
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-50 sm:hidden" role="dialog" aria-modal="true" aria-label="Más módulos del panel">
          <button type="button" className="absolute inset-0 bg-night/65" onClick={() => setOpen(false)} aria-label="Cerrar menú" />
          <section className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-[1.75rem] border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-paper/95 px-5 py-4 backdrop-blur">
              <div>
                <p className="text-[0.65rem] font-bold tracking-[0.14em] text-brand-300 uppercase">
                  {isCashier ? "Mostrador · Caja" : "Panel Strong Gym"}
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-ink">
                  {isCashier ? "Permisos activos" : "Todos los módulos"}
                </h2>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar" className="grid size-10 place-items-center rounded-full border border-line text-mist hover:border-brand hover:text-ink">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-6 px-5 py-5">
              {PANEL_NAV_GROUPS.map((group) => {
                const groupModules = rest.filter((module) => module.navGroup === group.id);
                if (!groupModules.length) return null;
                return (
                  <section key={group.id} aria-labelledby={`more-${group.id}`}>
                    <h3 id={`more-${group.id}`} className="mb-3 text-[0.65rem] font-bold tracking-[0.13em] text-fog uppercase">{group.label}</h3>
                    <div className="space-y-4">
                      {groupModules.map((module) => {
                        const Icon = PANEL_ICONS[module.id];
                        const active = module.id === activeId;
                        return (
                          <div key={module.id} className="rounded-2xl border border-line bg-card p-3">
                            <Link
                              href={`${prefix}${module.href}`}
                              onClick={() => setOpen(false)}
                              aria-current={active ? "page" : undefined}
                              className="flex min-h-11 items-center gap-3 rounded-xl px-2 font-bold text-ink"
                            >
                              <span className="grid size-9 place-items-center rounded-xl bg-brand/10 text-brand-300"><Icon className="size-4.5" aria-hidden="true" /></span>
                              <span className="flex-1">{module.label}</span>
                              <ChevronDown className="size-4 rotate-[-90deg] text-fog" aria-hidden="true" />
                              <LinkPending label={`Abriendo ${module.label}…`} />
                            </Link>
                            {module.children.length > 0 ? (
                              <ul className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-3">
                                {module.children.map((child) => (
                                  <li key={child.id}>
                                    <Link
                                      href={`${prefix}${child.href}`}
                                      onClick={() => setOpen(false)}
                                      aria-current={isCurrentChild(child.href) ? "page" : undefined}
                                      className={cn(
                                        "flex min-h-10 items-center rounded-xl border px-3 py-2 text-[0.78rem] font-medium transition-colors",
                                        isCurrentChild(child.href) ? "border-brand/40 bg-brand/10 text-brand-300" : "border-line bg-paper text-mist hover:border-brand/50 hover:text-ink",
                                      )}
                                    >
                                      {child.label}
                                      <LinkPending label={`Abriendo ${child.label}…`} />
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
