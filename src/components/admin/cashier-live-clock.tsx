"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";

const TIME_FORMATTER_ES = new Intl.DateTimeFormat("es-NI", {
  timeZone: "America/Managua",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const TIME_FORMATTER_EN = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Managua",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/**
 * Reloj en vivo en hora de Managua (America/Managua) para el mostrador.
 * Arranca con el valor renderizado en el servidor y actualiza únicamente desde
 * el intervalo para evitar parpadeos y setState sincrónicos en efectos.
 */
export function CashierLiveClock({
  initialTime,
  dateLabel,
  locale,
}: {
  initialTime: string;
  dateLabel: string;
  locale: "es" | "en";
}) {
  const [time, setTime] = useState(initialTime);

  useEffect(() => {
    const formatter = locale === "en" ? TIME_FORMATTER_EN : TIME_FORMATTER_ES;
    const id = window.setInterval(() => {
      setTime(formatter.format(new Date()));
    }, 15_000);
    return () => window.clearInterval(id);
  }, [locale]);

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-mist">
      <Clock3 className="size-3.5 text-brand-300" aria-hidden="true" />
      <time suppressHydrationWarning className="font-semibold text-white tabular-nums">
        {time}
      </time>
      <span className="text-fog" aria-hidden="true">·</span>
      <span className="capitalize text-mist">{dateLabel}</span>
    </span>
  );
}
