"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { useOrdenesAlertas } from "@/lib/hooks/use-ordenes-alertas";
import { cn } from "@/lib/utils";

/**
 * Badge en la navegación del panel: muestra el número de órdenes nuevas
 * (pendientes / por_verificar) detectadas por Realtime + polling. Al
 * hacer clic, lleva a "Ventas online" para atenderlas. El badge parpadea
 * cuando hay órdenes nuevas.
 *
 * Se muestra solo si hay al menos una orden nueva (count > 0).
 */
export function VentasNavBadge() {
  const { locale } = useDictionary();
  const { count } = useOrdenesAlertas({ intervalMs: 25_000 });

  if (count <= 0) return null;

  return (
    <Link
      href={`/${locale}/panel/ventas/online`}
      aria-label="Ventas online pendientes"
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-warn px-2 py-0.5 text-[0.65rem] font-bold text-onwarn animate-pulse",
      )}
    >
      <Bell className="size-3" aria-hidden="true" />
      {count}
    </Link>
  );
}
