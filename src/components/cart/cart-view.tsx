"use client";

import Link from "next/link";
import { Minus, Plus, Trash2, ShoppingBag, ArrowRight } from "lucide-react";
import { useCart } from "./cart-provider";
import { CART_MAX_QTY } from "@/lib/cart";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Vista del carrito: imagen, nombre, precio, +/- cantidad, eliminar,
 * subtotal/total y "Continuar compra".
 *
 * Los precios son referenciales; el total real lo fija la base al crear
 * la orden. No se descuenta stock acá.
 */
export function CartView({
  labels,
  hrefTienda,
  hrefCheckout,
}: {
  labels: {
    title: string;
    empty: string;
    goToStore: string;
    item: string;
    unitPrice: string;
    qty: string;
    subtotal: string;
    remove: string;
    checkout: string;
    maxQty: string;
    currency: string;
  };
  hrefTienda: string;
  hrefCheckout: string;
}) {
  const { cart, subtotal, increment, decrement, remove } = useCart();

  if (cart.length === 0) {
    return (
      <div className="rounded-3xl border border-line bg-card p-8 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-cloud text-fog">
          <ShoppingBag className="size-6" aria-hidden="true" />
        </span>
        <p className="mt-4 text-ink">{labels.empty}</p>
        <ButtonLink href={hrefTienda} className="mt-6" size="sm">
          {labels.goToStore}
        </ButtonLink>
      </div>
    );
  }

  const formatMoney = (value: number) =>
    new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO" }).format(value);

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line rounded-3xl border border-line bg-card">
        {cart.map((item) => (
          <li key={item.product_id} className="flex items-center gap-4 p-4">
            {item.image ? (
              // image_data es una data URL o ruta; no hay confianza en el
              // origen, así que se renderiza como <img> plano.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.image}
                alt={item.name}
                className="size-16 shrink-0 rounded-xl border border-line object-cover"
              />
            ) : (
              <span className="grid size-16 shrink-0 place-items-center rounded-xl border border-line bg-cloud text-fog">
                <ShoppingBag className="size-5" aria-hidden="true" />
              </span>
            )}

            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{item.name}</p>
              <p className="text-xs text-fog">
                {labels.unitPrice}: {formatMoney(item.price)}
              </p>
              <p className="mt-1 text-xs text-fog">
                {item.qty} × {formatMoney(item.price)}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => decrement(item.product_id)}
                aria-label="Disminuir cantidad"
                className="grid size-8 place-items-center rounded-full border border-line text-ink transition-colors hover:border-brand/40"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span className="w-8 text-center font-semibold tabular-nums" aria-label={labels.qty}>
                {item.qty}
              </span>
              <button
                type="button"
                onClick={() => increment(item.product_id)}
                disabled={item.qty >= CART_MAX_QTY}
                aria-label="Aumentar cantidad"
                className="grid size-8 place-items-center rounded-full border border-line text-ink transition-colors hover:border-brand/40 disabled:opacity-40"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
              {item.qty >= CART_MAX_QTY ? (
                <span className="ml-1 text-[0.6875rem] text-fog">{labels.maxQty}</span>
              ) : null}
            </div>

            <div className="w-24 shrink-0 text-right font-bold tabular-nums text-ink">
              {formatMoney(item.price * item.qty)}
            </div>

            <button
              type="button"
              onClick={() => remove(item.product_id)}
              aria-label={labels.remove}
              className="grid size-8 place-items-center rounded-full text-fog transition-colors hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 rounded-3xl border border-line bg-paper p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-fog">{labels.subtotal}</p>
          <p className="text-2xl font-bold tabular-nums text-ink">{formatMoney(subtotal)}</p>
        </div>
        <div className="flex items-center gap-3">
          <ButtonLink href={hrefTienda} size="sm" variant="outline">
            {labels.goToStore}
          </ButtonLink>
          <ButtonLink href={hrefCheckout} size="lg">
            {labels.checkout}
            <ArrowRight className="size-4" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>

      <p className="text-center text-xs text-fog">{labels.currency}</p>
    </div>
  );
}
