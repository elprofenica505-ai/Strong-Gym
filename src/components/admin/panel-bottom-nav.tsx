"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, MoreHorizontal, X } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { PANEL_ICONS } from "@/components/admin/panel-nav";
import { LinkPending } from "@/components/ui/link-pending";
import {
  ADMIN_CHILD_GROUPS,
  activeModuleId,
  bottomNavRest,
  bottomNavTabs,
  type PanelModule,
} from "@/lib/admin/modules";
import { cn } from "@/lib/utils";

/**
 * Barra inferior del panel en el celular: las secciones diarias a un toque
 * del pulgar y un cajón «Más» con el resto agrupado (Equipo, Catálogo,
 * Sistema). Sustituye a la grilla superior en pantallas chicas; en sm o
 * mayor vive el menú lateral fijo y la grilla del PanelNav.
 */
interface PanelBadges {
  trainerRequests: number | null;
  unreadMessages: number | null;
  receivables: number | null;
}

export function PanelBottomNav({ modules }: { modules: PanelModule[] }) {
  const { locale } = useDictionary();
  const pathname = usePathname() ?? "";
  const [abierto, setAbierto] = useState(false);
  const [badges, setBadges] = useState<PanelBadges | null>(null);
  const localePrefix = `/${locale}`;
  const relative = pathname.startsWith(localePrefix)
    ? pathname.slice(localePrefix.length) || "/"
    : pathname;

  const tabs = bottomNavTabs(modules);
  const rest = bottomNavRest(modules);

  // El cajón se cierra al navegar (cada link lo cierra), con Escape o
  // tocando el fondo; mientras está abierto no se scrollea el fondo.

  useEffect(() => {
    if (!abierto) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAbierto(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [abierto]);

  // Conteos para los badges: se piden al montar y se refrescan cada minuto.
  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch("/api/panel/badges")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: unknown) => {
          if (alive && data && typeof data === "object") setBadges(data as PanelBadges);
        })
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  // Sólo el panel con varias secciones: el entrenador ve un módulo solo.
  if (tabs.length < 3) return null;

  const activeId = activeModuleId(relative, modules);
  const columnas = rest.length > 0 ? tabs.length + 1 : tabs.length;
  const enMas = rest.some((m) => m.id === activeId);

  const badgeNumber = (value: number | null | undefined): string | null =>
    value && value > 0 ? (value > 99 ? "99+" : String(value)) : null;
  const badgeFor = (id: string): string | null =>
    id === "finanzas"
      ? badgeNumber(badges?.receivables)
      : id === "operacion"
        ? badgeNumber(badges?.unreadMessages)
        : null;
  const masBadge = badgeNumber(badges?.trainerRequests);

  return (
    <>
      <nav
        aria-label="Navegación principal del panel"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur-xl print:hidden sm:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` }}>
          {tabs.map((m) => {
            const Icon = PANEL_ICONS[m.id];
            const isActive = m.id === activeId;
            return (
              <li key={m.id}>
                <Link
                  href={`${localePrefix}${m.href}`}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative flex flex-col items-center justify-center gap-0.5 px-1 py-2 text-center text-[0.625rem] leading-tight font-semibold transition-colors",
                    isActive ? "bg-brand/10 text-brand-300" : "text-mist hover:text-ink",
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                  <span className="max-w-full truncate">{m.label}</span>
                  {badgeFor(m.id) ? (
                    <span
                      className="absolute top-1 right-2 min-w-4 rounded-full bg-alert px-1 text-center text-[0.5625rem] leading-4 font-bold text-white"
                      aria-hidden="true"
                    >
                      {badgeFor(m.id)}
                    </span>
                  ) : null}
                  <LinkPending label={`Abriendo ${m.label}…`} />
                </Link>
              </li>
            );
          })}
          {rest.length > 0 ? (
            <li>
              <button
                type="button"
                onClick={() => setAbierto(true)}
                aria-expanded={abierto}
                className={cn(
                  "relative flex w-full flex-col items-center justify-center gap-0.5 px-1 py-2 text-center text-[0.625rem] leading-tight font-semibold transition-colors",
                  enMas ? "bg-brand/10 text-brand-300" : "text-mist hover:text-ink",
                )}
              >
                <MoreHorizontal className="size-5" aria-hidden="true" />
                <span>Más</span>
                {masBadge ? (
                  <span
                    className="absolute top-1 right-2 min-w-4 rounded-full bg-alert px-1 text-center text-[0.5625rem] leading-4 font-bold text-white"
                    aria-hidden="true"
                  >
                    {masBadge}
                  </span>
                ) : null}
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      {abierto ? (
        <div
          className="fixed inset-0 z-50 sm:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Más secciones del panel"
        >
          <div
            className="absolute inset-0 bg-night/60"
            onClick={() => setAbierto(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
            <div className="sticky top-0 flex items-center justify-between border-b border-line bg-paper px-5 py-4">
              <h2 className="text-[1rem] font-semibold text-ink">Más secciones</h2>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar"
                className="grid size-9 place-items-center rounded-full border border-line text-mist transition-colors hover:border-brand hover:text-ink"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="px-5 py-4">
              {rest.map((m) => (
                <div key={m.id} className="mb-5 last:mb-0">
                  <Link
                    href={`${localePrefix}${m.href}`}
                    onClick={() => setAbierto(false)}
                    className="mb-2 flex items-center gap-1 rounded-xl px-2 py-2 text-[0.9375rem] font-semibold text-ink transition-colors hover:bg-cloud"
                  >
                    {m.label}
                    <ChevronRight className="size-4 text-mist" aria-hidden="true" />
                    <LinkPending label={`Abriendo ${m.label}…`} />
                  </Link>
                  {m.children.length > 0 ? (
                    <div className="space-y-4">
                      {ADMIN_CHILD_GROUPS.map((group) => {
                        const kids = m.children.filter((c) => c.group === group.id);
                        if (kids.length === 0) return null;
                        return (
                          <div key={group.id}>
                            <p className="px-2 pb-1 text-[0.6875rem] font-semibold tracking-[0.12em] text-fog uppercase">
                              {group.label}
                            </p>
                            <ul className="grid grid-cols-2 gap-2">
                              {kids.map((c) => {
                                const isActive =
                                  relative === c.href || relative.startsWith(c.href + "/");
                                return (
                                  <li key={c.id}>
                                    <Link
                                      href={`${localePrefix}${c.href}`}
                                      onClick={() => setAbierto(false)}
                                      aria-current={isActive ? "page" : undefined}
                                      className={cn(
                                        "block rounded-xl border px-3 py-2.5 text-[0.8125rem] font-medium transition-colors",
                                        isActive
                                          ? "border-brand bg-brand/10 text-brand-300"
                                          : "border-line text-mist hover:border-brand/40 hover:text-ink",
                                      )}
                                    >
                                      {c.label}
                                      <LinkPending label={`Abriendo ${c.label}…`} />
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
