"use client";

import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrdenesAlertas, type NuevaOrden } from "@/lib/hooks/use-ordenes-alertas";

interface VentasAlertLabels {
  alert: string;
  alertName: string;
  alertTotal: string;
  dismiss: string;
}

/**
 * Banner de alerta de venta online para paneles de caja/ventas. Se monta
 * en cualquier pantalla de staff y, al llegar una orden `pendiente` o
 * `por_verificar`, reproduce el sonido de alerta (en el hook) y muestra
 * un banner con el cliente y el total. El sonido se desactiva con
 * `localStorage["sound-muted"] = "1"`.
 *
 * Requiere Supabase configurado; si no hay cliente, no muestra nada.
 */
export function VentasAlertBanner({ labels }: { labels: VentasAlertLabels }) {
  const { latest, clear } = useOrdenesAlertas();

  if (!latest) return null;

  const total = new Intl.NumberFormat("es-NI", {
    style: "currency",
    currency: latest.currency || "NIO",
  }).format(latest.total);

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Bell className="size-4 shrink-0 animate-pulse text-warn" aria-hidden="true" />
        <p className="text-sm font-semibold text-ink">{labels.alert}</p>
        <p className="truncate text-sm text-fog">
          {labels.alertName}: <strong className="text-ink">{latest.full_name}</strong> ·{" "}
          {labels.alertTotal}: <strong className="text-ink">{total}</strong>
        </p>
      </div>
      <Button onClick={clear} variant="ghost" size="sm" className="shrink-0">
        {labels.dismiss}
      </Button>
    </div>
  );
}

export type { NuevaOrden };
