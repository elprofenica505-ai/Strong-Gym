"use client";

import { useState } from "react";
import { ShoppingBag, Check } from "lucide-react";
import { useCart } from "./cart-provider";
import type { CartItem } from "@/lib/cart";
import { cn } from "@/lib/utils";

/**
 * Botón "Agregar al carrito" público.
 *
 * Los datos del producto vienen del catálogo (server). El precio que se
 * guarda en el carrito es únicamente referencial: el servidor reconosulta
 * el precio/stock real al crear la orden (`embudo_crear_orden`).
 */
export function AddToCartButton({
  product,
  qty = 1,
  className,
  label,
  disabled = false,
}: {
  product: Pick<CartItem, "product_id" | "name" | "price" | "category" | "image">;
  qty?: number;
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  const { add } = useCart();
  const [agregado, setAgregado] = useState(false);

  const onClick = () => {
    if (disabled) return;
    add({ ...product }, qty);
    setAgregado(true);
    window.setTimeout(() => setAgregado(false), 1400);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label ?? `Agregar ${product.name} al carrito`}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full bg-brand px-4 py-2.5 text-sm font-semibold text-onbrand transition-colors hover:bg-brand-300 active:scale-[0.98]",
        className,
      )}
    >
      {agregado ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <ShoppingBag className="size-4" aria-hidden="true" />
      )}
      {agregado ? "Agregado" : label ?? "Agregar al carrito"}
    </button>
  );
}
