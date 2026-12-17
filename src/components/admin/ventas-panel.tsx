"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X, RefreshCw, Package, Bell } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useOrdenesAlertas, type NuevaOrden } from "@/lib/hooks/use-ordenes-alertas";

interface Orden {
  id: string;
  public_id: string;
  full_name: string;
  phone: string;
  status: string;
  total: number;
  currency: string;
  pay_method?: string;
  pay_reference?: string;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
  created_at: string;
  plan_name?: string | null;
}

interface VentasLabels {
  title: string;
  subtitle: string;
  loading: string;
  empty: string;
  ref: string;
  method: string;
  total: string;
  date: string;
  confirm: string;
  reject: string;
  confirming: string;
  rejected: string;
  status: string;
  back: string;
  error: string;
  alert: string;
  alertName: string;
  alertTotal: string;
  dismiss: string;
}

const STATUS_CLASS: Record<string, string> = {
  pendiente: "bg-cloud text-fog",
  por_verificar: "bg-warn/15 text-warn",
  pagada: "bg-ok/15 text-ok",
  cancelada: "bg-danger-soft text-danger",
};

/**
 * Panel de ventas online: lista las órdenes del embudo y permite confirmar
 * o rechazar. Confirmar ejecuta `embudo_confirmar_orden` (idempotente,
 * transaccional: cobro + plan + stock). Rechazar executa
 * `embudo_cancelar_orden` (idempotente, sin tocar stock/cobros).
 */
export function VentasPanel({ labels }: { labels: VentasLabels }) {
  const [ordenes, setOrdenes] = useState<Orden[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accionId, setAccionId] = useState<string | null>(null);
  // Alertas: Realtime + polling. Al llegar una orden nueva, recarga el
  // listado y muestra el banner con sonido.
  const { latest, count, clear } = useOrdenesAlertas();

  const cargar = useCallback(async () => {
    // No borrar el error aquí: confirmar/rechazar lo setean y luego recargan
    // el listado. Si cargar() lo resetea, el error real de la RPC nunca se
    // muestra. El error se limpia al entrar en confirmar/rechazar.
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError(labels.error);
      return;
    }
    const { data, error: err } = await supabase
      .from("embudo_orders")
      .select(
        "id, public_id, full_name, phone, status, total, currency, pay_method, pay_reference, confirmed_by, confirmed_at, created_at, plan_name",
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (err) {
      setError(labels.error);
      setOrdenes([]);
      return;
    }
    setOrdenes((data ?? []) as Orden[]);
  }, [labels.error]);

  useEffect(() => {
    // Carga inicial del listado; la regla de "no setState sync en effect"
    // no aplica porque `cargar` es async y el setState ocurre en el await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [cargar]);

  // Cuando llega una orden nueva, recarga el listado para que aparezca.
  useEffect(() => {
      if (!latest) return;
      // Cargar es async: el setState ocurre tras el await, no síncronico.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void cargar();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [latest?.id]);

  const formatAlertMoney = (orden: NuevaOrden) =>
    new Intl.NumberFormat("es-NI", {
      style: "currency",
      currency: orden.currency || "NIO",
    }).format(orden.total);

  const confirmar = async (orden: Orden) => {
    setAccionId(orden.id);
    setError(null);
    let res: Response;
    let body: { ok?: boolean; error?: string; code?: string } | null = null;
    try {
      res = await fetch("/api/admin/orders/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ orderId: orden.id }),
      });
      body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        code?: string;
      } | null;
    } catch {
      setAccionId(null);
      setError(labels.error);
      return;
    }
    setAccionId(null);
    if (!res.ok || !body?.ok) {
      const msg = body?.error ?? "";
      if (msg.includes("CASH_SHIFT_REQUIRED")) {
        setError("Primero tenés que iniciar tu turno de caja antes de confirmar esta venta.");
        cargar();
        return;
      }
      if (msg.includes("CASH_SHIFT_OTHER_USER")) {
        setError("Hay un turno abierto por otra persona. Debe cerrarse antes de confirmar ventas.");
        cargar();
        return;
      }
      console.error("[ventas] confirmar falló", orden.public_id, body);
      setError(`${labels.error} — ${body?.code ?? ""} ${msg}`.trim());
      cargar();
      return;
    }
    cargar();
  };

  const rechazar = async (orden: Orden) => {
    setAccionId(orden.id);
    setError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError(labels.error);
      setAccionId(null);
      return;
    }
    const { error: err } = await supabase.rpc("embudo_cancelar_orden", {
      p_order_id: orden.id,
    });
    setAccionId(null);
    if (err) {
      setError(labels.error);
      cargar();
      return;
    }
    cargar();
  };

  const formatMoney = (value: number, currency: string) =>
    new Intl.NumberFormat("es-NI", { style: "currency", currency: currency || "NIO" }).format(
      value,
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-fog">{labels.subtitle}</p>
        <Button onClick={cargar} variant="outline" size="sm">
          <RefreshCw className="size-4" aria-hidden="true" />
          {labels.back}
        </Button>
      </div>

      {error ? (
        <p className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}

      {latest ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Bell className="size-4 shrink-0 animate-pulse text-warn" aria-hidden="true" />
            <p className="text-sm font-semibold text-ink">
              {labels.alert}
            </p>
            <p className="truncate text-sm text-fog">
              {labels.alertName}: <strong className="text-ink">{latest.full_name}</strong> ·{" "}
              {labels.alertTotal}: <strong className="text-ink">{formatAlertMoney(latest)}</strong>
            </p>
          </div>
          <Button onClick={clear} variant="ghost" size="sm" className="shrink-0">
            {labels.dismiss}
          </Button>
        </div>
      ) : null}

      {ordenes === null ? (
        <p className="text-fog">{labels.loading}</p>
      ) : ordenes.length === 0 ? (
        <div className="rounded-3xl border border-line bg-card p-8 text-center text-fog">
          <Package className="mx-auto size-8" aria-hidden="true" />
          <p className="mt-3 text-sm">{labels.empty}</p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-3xl border border-line bg-card">
          {ordenes.map((orden) => (
            <li key={orden.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink">
                    {orden.full_name}
                    <span className="ml-2 font-mono text-xs text-fog">{orden.public_id}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-fog">
                    {orden.plan_name ?? labels.method} · {orden.phone}
                  </p>
                  <p className="mt-0.5 text-xs text-fog">
                    {new Date(orden.created_at).toLocaleString("es-NI")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums text-ink">
                    {formatMoney(Number(orden.total), orden.currency)}
                  </p>
                  {orden.pay_reference ? (
                    <p className="mt-0.5 text-xs text-fog">
                      {labels.ref}: {orden.pay_reference}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
                    STATUS_CLASS[orden.status] ?? "bg-cloud text-fog",
                  )}
                >
                  {orden.status}
                </span>

                {orden.status === "pendiente" || orden.status === "por_verificar" ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => confirmar(orden)}
                      disabled={accionId === orden.id}
                      loading={accionId === orden.id}
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      {accionId === orden.id ? labels.confirming : labels.confirm}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => rechazar(orden)}
                      disabled={accionId === orden.id}
                    >
                      {accionId === orden.id ? labels.rejected : labels.reject}
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
