"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCart } from "./cart-provider";
import { cn } from "@/lib/utils";

/**
 * Botón del carrito en el encabezado, con contador de artículos.
 * Sólo muestra el contador cuando hay algo en el carrito.
 */
export function CartButton({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className?: string;
}) {
  const { count } = useCart();

  return (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        "relative inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand/40",
        className,
      )}
    >
      <ShoppingBag className="size-4" aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{label}</span>
      {count > 0 ? (
        <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-brand px-1 text-[0.625rem] font-bold leading-none text-onbrand">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
