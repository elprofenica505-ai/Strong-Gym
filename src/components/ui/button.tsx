import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";

type Variant = "primary" | "outline" | "outline-dark" | "ghost" | "dark" | "white";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 font-semibold tracking-tight transition-all duration-200 " +
  "disabled:cursor-not-allowed disabled:opacity-50 select-none whitespace-nowrap " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-paper";

const variants: Record<Variant, string> = {
  /** Rojo de marca. La acción principal en todo el sitio. */
  primary:
    "bg-brand text-onbrand hover:bg-brand-600 active:scale-[0.98] shadow-[0_10px_30px_-12px_color-mix(in_srgb,var(--color-brand)_65%,transparent)]",
  /** Sobre fondo oscuro: borde tenue y texto blanco, se prende en rojo al pasar. */
  outline:
    "border border-ink/25 text-ink hover:border-brand hover:bg-brand/15 active:scale-[0.98]",
  /** Sobre la portada o el pie, que son negros. */
  "outline-dark":
    "border border-white/25 text-white hover:border-brand hover:bg-brand/15 active:scale-[0.98]",
  ghost: "text-mist hover:text-ink hover:bg-ink/10",
  /** Negro elevado: se lee sobre el rojo y sobre el fondo negro. */
  dark: "border border-white/12 bg-night-3 text-white hover:bg-night-2 active:scale-[0.98]",
  /** Blanco sólido: para usar encima del rojo. */
  white: "bg-white text-night hover:bg-white/90 active:scale-[0.98]",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-[0.8125rem] rounded-full",
  md: "h-11 px-5 text-[0.875rem] rounded-full",
  lg: "h-13 px-7 text-[0.9375rem] rounded-full",
};

export interface ButtonProps extends ComponentPropsWithoutRef<"button"> {
  variant?: Variant;
  size?: Size;
  /**
   * Muestra el giro de «Cargando» y bloquea el botón mientras la operación
   * viaja. Es lo que evita que se toque dos veces el mismo botón cuando la
   * respuesta tarda en el celular.
   */
  loading?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner size="sm" /> : null}
      {children}
    </button>
  );
}

export interface ButtonLinkProps extends ComponentPropsWithoutRef<typeof Link> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link className={cn(base, variants[variant], sizes[size], className)} {...props}>
      {children}
    </Link>
  );
}
