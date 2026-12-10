import { CalendarX } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Estado vacío reutilizable del panel: dice qué pasó y ofrece la acción
 * siguiente (navegar con `cta` o hacer algo en la misma pantalla con
 * `action`). Sin acción, sólo el texto.
 */
export function AdminEmpty({
  text,
  cta,
  action,
  inset = false,
  className,
}: {
  text: string;
  /** Navega a otra pantalla (href interno, con el locale). */
  cta?: { href: string; label: string };
  /** Acción en la misma pantalla: limpiar un filtro, abrir un formulario. */
  action?: { label: string; onClick: () => void; disabled?: boolean };
  /** true si va dentro de una tarjeta ya bordeada: sin borde propio. */
  inset?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-4 px-6 py-14 text-center",
        !inset && "rounded-2xl border border-line bg-card",
        className,
      )}
    >
      <CalendarX className="size-8 text-fog" aria-hidden="true" />
      <p className="max-w-sm text-[0.9375rem] text-mist">{text}</p>
      {cta ? (
        <ButtonLink href={cta.href} size="md">
          {cta.label}
        </ButtonLink>
      ) : null}
      {action ? (
        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={action.onClick}
          disabled={action.disabled}
        >
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
