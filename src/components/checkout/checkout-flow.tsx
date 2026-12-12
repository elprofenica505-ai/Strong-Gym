"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft, Loader2, Send } from "lucide-react";
import { useCart } from "@/components/cart/cart-provider";
import type { PlanVenta } from "@/lib/data/planes-venta";
import { Button, ButtonLink } from "@/components/ui/button";
import { whatsappLink } from "@/config/site";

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

/**
 * Flujo público de checkout: recoge nombre, teléfono y correo opcional,
 * junto con plan/membresía y los productos del carrito. Al finalizar:
 *   1) CREA la orden en el sistema (`POST /api/checkout` → RPC
 *      `embudo_crear_orden`) como **pendiente**, con método de pago NIO
 *      (Córdobas) y source 'whatsapp'.
 *   2) Incluye la referencia (public_id) de la orden en el mensaje.
 *   3) Redirige al WhatsApp del gimnasio con el resumen del pedido.
 *
 * El pago (efectivo en C$) se coordina por WhatsApp y lo confirma el
 * personal desde "Ventas online". El navegador nunca decide precio ni
 * método: lo fija la base.
 */
export function CheckoutFlow({
  labels,
  plans,
  locale,
  hrefCarrito,
}: {
  labels: CheckoutLabels;
  plans: PlanVenta[];
  locale: "es" | "en";
  hrefCarrito: string;
}) {
  const { cart, clear } = useCart();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");
  const [planId, setPlanId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatMoney = (value: number) =>
    new Intl.NumberFormat(locale === "es" ? "es-NI" : "en-US", {
      style: "currency",
      currency: "NIO",
    }).format(value);

  // Carrito vacío y sin plan seleccionado: no hay nada que comprar.
  if (cart.length === 0 && !planId) {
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

  /** Construye el mensaje de WhatsApp con el resumen del pedido. */
  const buildWhatsAppMessage = (publicId: string | null) => {
    const lines: string[] = [];
    lines.push(
      locale === "es"
        ? "Hola, quiero realizar un pedido del gimnasio."
        : "Hi, I would like to place a gym order.",
    );
    if (publicId) {
      lines.push(
        locale === "es"
          ? `Referencia de pedido: ${publicId}`
          : `Order reference: ${publicId}`,
      );
    }
    lines.push(`${labels.nombre}: ${nombre.trim()}`);
    lines.push(`${labels.telefono}: ${telefono.trim()}`);
    if (correo.trim()) lines.push(`${labels.correo}: ${correo.trim()}`);
    const activePlan = plans.find((p) => p.id === planId);
    if (activePlan) lines.push(`${labels.plan}: ${activePlan.name}`);
    if (cart.length > 0) {
      lines.push(locale === "es" ? "Productos:" : "Products:");
      for (const item of cart) {
        lines.push(`- ${item.name} ×${item.qty} (${formatMoney(item.price * item.qty)})`);
      }
    }
    const total =
      cart.reduce((sum, item) => sum + item.price * item.qty, 0) +
      (activePlan ? activePlan.priceNio ?? 0 : 0);
    lines.push(
      `${labels.precio}: ${formatMoney(total)} · ${locale === "es" ? "pago en C$ por este chat" : "payment in C$ via this chat"}`,
    );
    return lines.join("\n");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validación del navegador.
    const cleanTelefono = telefono.replace(/\D/g, "");
    if (nombre.trim().length < 2) {
      setError(labels.error);
      return;
    }
    if (cleanTelefono.length < 6) {
      setError(labels.error);
      return;
    }
    if (!planId && cart.length === 0) {
      setError(labels.error);
      return;
    }

    setSubmitting(true);

    // 1) Crear la orden en el sistema como PENDIENTE antes de ir a WhatsApp.
    let publicId: string | null = null;
    try {
      const payload = {
        plan_id: planId || null,
        items: cart.map((item) => ({
          product_id: item.product_id,
          qty: item.qty,
        })),
        full_name: nombre.trim(),
        phone: cleanTelefono,
        email: correo.trim() || null,
        pay_method: null,
        source: "whatsapp",
      };
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(labels.error);
        setSubmitting(false);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        data?: { public_id?: string };
      } | null;
      publicId = json?.data?.public_id ?? null;
    } catch {
      setError(labels.error);
      setSubmitting(false);
      return;
    }

    // 2) Limpiar el carrito y redirigir al WhatsApp con el resumen + referencia.
    clear();
    const message = buildWhatsAppMessage(publicId);
    // Pequeña pausa para que el botón muestre "Redirigiendo…" y luego enviar.
    window.setTimeout(() => {
      window.location.href = whatsappLink(message);
    }, 350);
  };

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

      <p className="text-center text-xs text-fog">
        {locale === "es"
          ? "Al continuar te dirigimos a WhatsApp para coordinar el pago en córdobas (C$)."
          : "Continue to WhatsApp to arrange payment in córdobas (C$)."}
      </p>

      <Button type="button" onClick={() => (window.location.href = hrefCarrito)} variant="ghost" size="sm" className="w-full">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {labels.back}
      </Button>
    </form>
  );
}
