"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Banknote,
  CalendarDays,
  CircleHelp,
  Dumbbell,
  LayoutDashboard,
  Package,
  Settings2,
  ShoppingCart,
  Users,
  Wallet,
} from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { LinkPending } from "@/components/ui/link-pending";
import { activeModuleId, type PanelModule } from "@/lib/admin/modules";
import { cn } from "@/lib/utils";

export const PANEL_ICONS = {
  inicio: LayoutDashboard,
  clientes: Users,
  ventas: ShoppingCart,
  caja: Banknote,
  finanzas: Wallet,
  clases: CalendarDays,
  inventario: Package,
  equipo: Users,
  configuracion: Settings2,
  ayuda: CircleHelp,
  entrenador: Dumbbell,
} as const;

/**
 * Contexto de sección: la navegación global se concentra en el menú lateral;
 * aquí sólo se muestran las tareas propias de la sección actual.
 */
export function PanelNav({ modules }: { modules: PanelModule[] }) {
  const { locale } = useDictionary();
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const localePrefix = `/${locale}`;
  const relative = pathname.startsWith(localePrefix)
    ? pathname.slice(localePrefix.length) || "/"
    : pathname;
  const route = `${relative}?${searchParams.toString()}`;
  const activeId = activeModuleId(route, modules);
  const active = modules.find((module) => module.id === activeId) ?? null;

  if (!active || active.children.length === 0) return null;

  return (
    <div className="border-b border-line/70 bg-paper/85">
      <div className="container-x flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[0.65rem] font-bold tracking-[0.14em] text-fog uppercase">
            En esta sección
          </span>
          <span className="text-fog" aria-hidden="true">·</span>
          <span className="text-[0.8125rem] font-semibold text-ink">{active.label}</span>
        </div>
        <nav
          aria-label={`Tareas de ${active.label}`}
          className="flex min-w-0 gap-2 overflow-x-auto pb-0.5 sm:flex-wrap"
        >
          {active.children.map((child) => {
            const [childPath, childQuery] = child.href.split("?", 2);
            const isChildActive =
              relative === childPath && (!childQuery || childQuery === searchParams.toString()) ||
              relative.startsWith(childPath + "/");
            return (
              <Link
                key={child.id}
                href={`${localePrefix}${child.href}`}
                aria-current={isChildActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center rounded-xl border px-3 py-1.5 text-[0.75rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                  isChildActive
                    ? "border-brand/40 bg-brand/10 text-brand-300"
                    : "border-line bg-card text-mist hover:border-brand/50 hover:text-ink",
                )}
              >
                {child.label}
                <LinkPending label={`Abriendo ${child.label}…`} />
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
