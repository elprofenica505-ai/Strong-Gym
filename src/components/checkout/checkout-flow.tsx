"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft, Loader2, Send, Receipt } from "lucide-react";
import { useCart } from "@/components/cart/cart-provider";
import type { MetodoPago } from "@/lib/data/tienda";
import type { PlanVenta } from "@/lib/data/planes-venta";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CheckoutLabels {
  title: string;
  subtitle: string;
  nombre: string;
  telefono: string;
  correo: string;
  plan: string;
  sinPlan: string;
  planSolo: string;
  productoSolo: string;
  precio: string;
  metodo: string;
  referencia: string;
  instrucciones: string;
  enviar: string;
  back: string;
  empty: string;
  referenciaRequerida: string;
  enviado: string;
  estado: string;
  verEstado: string;
  pendiente: string;
  porVerificar: string;
  pagada: string;
  cancelada: string;
  noEncontrado: string;
  error: string;
}

interface CheckoutResult {
  public_id: string;
  total: number;
  instrucciones?: string;
  plan_name?: string | null;
  estado: string;
}

const STATUS_LABEL: Record<string, keyof CheckoutLabels> = {
  pendiente: "pendiente",
  por_verificar: "porVerificar",
  pagada: "pagada",
  cancelada: "cancelada",
};

/**
 * Flujo público de checkout: recoge nombre, teléfono, correo opcional,
 * método de pago y referencia. Crea la orden por RPC (el servidor decide
 * precio y stock) y, si hay referencia, pasa la orden a "por_verificar".
 * Nunca confirma el pago: la confirmación es desde el panel.
 */
export function CheckoutFlow({
  labels,
  metodos,
  plans,
  locale,
  hrefCarrito,
}: {
  labels: CheckoutLabels;
  metodos: MetodoPago[];
  plans: PlanVenta[];
  locale: "es" | "en";
  hrefCarrito: string;
}) {
  const { cart, clear } = useCart();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");
  const [planId, setPlanId] = useState("");
  const [metodo, setMetodo] = useState(metodos[0]?.id ?? "");
  const [referencia, setReferencia] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);

  const formatMoney = (value: number) =>
    new Intl.NumberFormat(locale === "es" ? "es-NI" : "en-US", {
      style: "currency",
      currency: "NIO",
    }).format(value);

  // Carrito vacío y sin plan seleccionado: no hay nada que comprar.
  if (cart.length === 0 && !planId && !result) {
    return (
      <div className="rounded-3xl border border-line bg-card p-8 text-center">
        <p className="text-ink">{labels.empty}</p>
        <ButtonLink href={hrefCarrito} variant="outline" size="sm" className="mt-6">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {labels.back}
        </ButtonLink>
      </div>
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validación del navegador (la base valida igual, pero así se evita
    // enviar basura y se da feedback rápido).
    const cleanTelefono = telefono.replace(/\D/g, "");
    if (nombre.trim().length < 2) {
      setError(labels.error);
      return;
    }
    if (cleanTelefono.length < 6) {
      setError(labels.error);
      return;
    }
    // Orden vacía: ni plan ni productos. La base también lo rechazaría
    // (ORDEN_VACIA), pero se avisa acá para feedback inmediato.
    if (!planId && cart.length === 0) {
      setError(labels.error);
      return;
    }
    if (referencia.trim().length < 4) {
      setError(labels.referenciaRequerida);
      return;
    }
    if (!metodo) {
      setError(labels.error);
      return;
    }

    setSubmitting(true);
    try {
      // 1) Crear la orden: el servidor recalcula precio/stock/método.
      const crearRes = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: planId || null,
          items: cart.map((item) => ({ product_id: item.product_id, qty: item.qty })),
          full_name: nombre.trim(),
          phone: cleanTelefono,
          email: correo.trim() || null,
          pay_method: metodo,
        }),
      });
      const crear = (await crearRes.json()) as {
        data?: CheckoutResult;
        error?: string;
      };
      if (!crearRes.ok || !crear.data) {
        setError(crear.error ?? labels.error);
        setSubmitting(false);
        return;
      }

      let estado = crear.data.estado;

      // 2) Informar la referencia de pago -> pasa a "por_verificar".
      if (referencia.trim().length >= 4) {
        const pagoRes = await fetch("/api/checkout/pago", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            public_id: crear.data.public_id,
            reference: referencia.trim(),
          }),
        });
        const pago = (await pagoRes.json()) as { data?: { status: string }; error?: string };
        if (pagoRes.ok && pago.data?.status) {
          estado = pago.data.status;
        } else {
          // La orden ya quedó creada (pendiente). Se mantiene.
          estado = "pendiente";
        }
      }

      setResult({
        public_id: crear.data.public_id,
        total: crear.data.total,
        instrucciones: crear.data.instrucciones,
        plan_name: planId ? (plans.find((p) => p.id === planId)?.name ?? null) : null,
        estado,
      });
      clear();
    } catch {
      setError(labels.error);
    } finally {
      setSubmitting(false);
    }
  };

  const onConsult = async () => {
    if (!result) return;
    try {
      const res = await fetch(`/api/checkout?public_id=${encodeURIComponent(result.public_id)}`);
      const body = (await res.json()) as { data?: { status: string }; error?: string };
      if (body.data?.status) {
        setResult((prev) => (prev ? { ...prev, estado: body.data!.status } : prev));
      } else {
        setError(body.error ?? labels.noEncontrado);
      }
    } catch {
      setError(labels.error);
    }
  };

  // Pantalla de resultado / estado.
  if (result) {
    const statusKey = STATUS_LABEL[result.estado] ?? "pendiente";
    return (
      <div className="rounded-3xl border border-line bg-card p-8">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-ok/10 text-ok">
          <Receipt className="size-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-center text-xl font-bold text-ink">{labels.enviado}</h2>
        <dl className="mx-auto mt-6 max-w-sm space-y-3 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-fog">{labels.estado}</dt>
            <dd className="font-semibold text-ink">{labels[statusKey]}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-fog">N.º de pedido</dt>
            <dd className="font-mono font-semibold text-ink">{result.public_id}</dd>
          </div>
          {result.plan_name ? (
            <div className="flex justify-between gap-4">
              <dt className="text-fog">{labels.plan}</dt>
              <dd className="font-semibold text-ink">{result.plan_name}</dd>
            </div>
          ) : null}
          {result.total ? (
            <div className="flex justify-between gap-4">
              <dt className="text-fog">Total</dt>
              <dd className="font-bold tabular-nums text-ink">{formatMoney(result.total)}</dd>
            </div>
          ) : null}
        </dl>

        {result.instrucciones ? (
          <p className="mx-auto mt-5 max-w-sm rounded-2xl bg-cloud p-4 text-sm text-fog">
            <span className="block font-semibold text-ink">{labels.instrucciones}</span>
            {result.instrucciones}
          </p>
        ) : null}

        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={onConsult} variant="outline" size="sm">
            {labels.verEstado}
          </Button>
        </div>
        <p className="mt-4 text-center text-xs text-fog">
          {labels.pagada}: solo el personal del gimnasio confirma el cobro.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="rounded-3xl border border-line bg-paper p-5">
        <label className="block text-sm font-semibold text-ink">
          {labels.plan}
          <select
            value={planId}
            onChange={(e) => setPlanId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-ink outline-none transition-colors focus:border-brand/60"
          >
            <option value="">{labels.sinPlan}</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-3 text-xs text-fog">{labels.planSolo} · {labels.productoSolo}</p>
      </div>

      <div className="rounded-3xl border border-line bg-paper p-5">
        <label className="block text-sm font-semibold text-ink">
          {labels.nombre}
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="name"
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-ink outline-none transition-colors focus:border-brand/60"
            required
          />
        </label>

        <label className="mt-4 block text-sm font-semibold text-ink">
          {labels.telefono}
          <input
            type="tel"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            autoComplete="tel"
            inputMode="numeric"
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-ink outline-none transition-colors focus:border-brand/60"
            required
          />
        </label>

        <label className="mt-4 block text-sm font-semibold text-ink">
          {labels.correo}
          <input
            type="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            autoComplete="email"
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-ink outline-none transition-colors focus:border-brand/60"
          />
        </label>
      </div>

      <div className="rounded-3xl border border-line bg-paper p-5">
        <label className="block text-sm font-semibold text-ink">
          {labels.metodo}
          <select
            value={metodo}
            onChange={(e) => setMetodo(e.target.value)}
            className={cn(
              "mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-ink outline-none transition-colors focus:border-brand/60",
            )}
            required
          >
            {metodos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        <label className="mt-4 block text-sm font-semibold text-ink">
          {labels.referencia}
          <input
            type="text"
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
            inputMode="text"
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-ink outline-none transition-colors focus:border-brand/60"
            required
          />
        </label>
      </div>

      {error ? (
        <p className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full" loading={submitting}>
        {!submitting ? (
          <>
            <Send className="size-4" aria-hidden="true" />
            {labels.enviar}
          </>
        ) : (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        )}
      </Button>

      <Button type="button" onClick={() => (window.location.href = hrefCarrito)} variant="ghost" size="sm" className="w-full">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {labels.back}
      </Button>
    </form>
  );
}
