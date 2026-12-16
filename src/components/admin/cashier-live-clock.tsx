"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import {
  getManaguaClockParts,
  type ManaguaClockParts,
} from "@/lib/finance/cashier-shift";

/**
 * Reloj en vivo en hora de Managua (America/Managua) para el mostrador.
 * - `compact`: línea discreta en el encabezado del turno activo (15 s).
 * - `hero`: reloj protagonista con segundos en la pantalla de inicio de turno (1 s).
 * Arranca con el valor renderizado en el servidor para evitar parpadeos e
 * inconsistencias de hidratación.
 */
export function CashierLiveClock({
  initialTime,
  dateLabel,
  locale,
  variant = "compact",
  initialParts,
  onTick,
}: {
  initialTime?: string;
  dateLabel?: string;
  locale: "es" | "en";
  variant?: "compact" | "hero";
  initialParts?: ManaguaClockParts;
  onTick?: (parts: ManaguaClockParts) => void;
}) {
  const [parts, setParts] = useState<ManaguaClockParts | null>(() => initialParts ?? null);
  const [compactTime, setCompactTime] = useState(
    initialTime ?? initialParts?.timeShort ?? "",
  );

  useEffect(() => {
    const intervalMs = variant === "hero" ? 1_000 : 15_000;
    const update = () => {
      const next = getManaguaClockParts(new Date(), locale);
      if (variant === "hero") {
        setParts(next);
        onTick?.(next);
      } else {
        setCompactTime(next.timeShort);
      }
    };
    const id = window.setInterval(update, intervalMs);
    return () => window.clearInterval(id);
  }, [locale, onTick, variant]);

  if (variant === "hero") {
    const digits = parts?.timeDigits ?? "12:00:00";
    const period = parts?.dayPeriod ?? "AM";
    const resolvedDate = parts?.dateLabel ?? dateLabel ?? "";
    const tzLabel = locale === "en" ? "Managua, Nicaragua" : "Managua, Nicaragua";

    return (
      <div className="flex flex-col items-center justify-center">
        <div className="flex items-baseline justify-center gap-2.5 sm:gap-4">
          <time
            suppressHydrationWarning
            className="cashier-neon-clock font-mono text-[clamp(3.15rem,11vw,6.75rem)] font-black leading-none tracking-[-0.04em]"
          >
            {digits}
          </time>
          <span
            suppressHydrationWarning
            className="rounded-lg border border-brand-300/45 bg-brand/20 px-2.5 py-1 text-[clamp(0.85rem,2vw,1.35rem)] font-extrabold tracking-[0.14em] text-white shadow-[0_0_18px_rgba(255,42,52,0.5)] sm:px-3 sm:py-1.5"
          >
            {period}
          </span>
        </div>
        <p
          suppressHydrationWarning
          className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs font-medium tracking-wide text-white/75 sm:text-sm"
        >
          <span className="capitalize text-white/90">{resolvedDate}</span>
          <span className="text-brand-300" aria-hidden="true">·</span>
          <span>{tzLabel}</span>
        </p>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-mist">
      <Clock3 className="size-3.5 text-brand-300" aria-hidden="true" />
      <time suppressHydrationWarning className="font-semibold text-white tabular-nums">
        {compactTime}
      </time>
      {dateLabel ? (
        <>
          <span className="text-fog" aria-hidden="true">·</span>
          <span className="capitalize text-mist">{dateLabel}</span>
        </>
      ) : null}
    </span>
  );
}
