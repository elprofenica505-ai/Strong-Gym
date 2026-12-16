"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { ArrowRight, NotebookPen } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import {
  getContingencyServerSnapshot,
  getContingencySnapshot,
  subscribeContingency,
  summarizeContingency,
} from "@/lib/contingency";

/**
 * Aviso discreto dentro del panel cuando este navegador tiene anotaciones
 * pendientes tomadas en la libreta de emergencia sin internet.
 */
export function ContingencyPendingBanner({ enabled }: { enabled: boolean }) {
  const { locale } = useDictionary();
  const pathname = usePathname() ?? "";
  const entries = useSyncExternalStore(
    subscribeContingency,
    getContingencySnapshot,
    getContingencyServerSnapshot,
  );

  if (!enabled || pathname.includes("/panel/contingencia")) return null;
  const { pending } = summarizeContingency(entries);
  if (pending === 0) return null;

  const isEn = locale === "en";
  return (
    <div className="border-b border-amber-500/35 bg-amber-500/10 print:hidden">
      <div className="container-x flex flex-wrap items-center justify-between gap-2 py-2.5 text-[0.8125rem] text-amber-100">
        <span className="inline-flex items-center gap-2 font-medium">
          <NotebookPen className="size-4 shrink-0 text-amber-400" aria-hidden="true" />
          {isEn
            ? `You have ${pending} offline ${pending === 1 ? "note" : "notes"} not entered into the system yet.`
            : `Tenés ${pending} ${pending === 1 ? "anotación" : "anotaciones"} en la libreta sin internet pendiente${pending === 1 ? "" : "s"} de pasar al sistema.`}
        </span>
        <Link
          href={`/${locale}/panel/contingencia`}
          className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-[0.75rem] font-bold text-amber-100 transition-colors hover:bg-amber-500/25"
        >
          {isEn ? "Review now" : "Revisar ahora"}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
