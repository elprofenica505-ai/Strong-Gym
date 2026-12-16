"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search, UserRound } from "lucide-react";
import { useApp } from "@/components/providers/app-provider";
import { useDictionary } from "@/components/providers/dictionary-provider";
import {
  buildSearchIndex,
  normalizeSearch,
  searchEntries,
} from "@/lib/admin/search-index";
import { CASHIER_PERMISSIONS_OFF } from "@/lib/finance/cashier-permissions";
import { cn } from "@/lib/utils";

interface ClientHit {
  fullName: string;
}

/**
 * Paleta de búsqueda del panel (lupa en la barra superior y Ctrl/⌘+K):
 * destinos del menú según el rol del usuario y, desde tres letras, las
 * primeras fichas de clientes del CRM. Sólo se carga al abrirse.
 */
export function PanelCommandPalette({ onClose }: { onClose: () => void }) {
  const { locale } = useDictionary();
  const { user, isDemo, cashierPermissions } = useApp();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [clients, setClients] = useState<ClientHit[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [active, setActive] = useState(0);

  // Sin usuario (modo demo) se muestra todo; con usuario, sólo lo que su rol ve.
  const index = useMemo(
    () =>
      buildSearchIndex(
        user?.role ?? null,
        !user,
        !isDemo && user?.role === "cashier"
          ? (cashierPermissions ?? CASHIER_PERMISSIONS_OFF)
          : undefined,
      ),
    [user, isDemo, cashierPermissions],
  );
  const results = useMemo(() => searchEntries(index, query), [index, query]);
  const total = results.length + clients.length;
  const safeActive = total > 0 ? Math.min(active, total - 1) : 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // El fondo no debe scrollear mientras la paleta está abierta.
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  // El debounce vive en un ref y corre en el onChange (un evento), nunca como
  // setState dentro de un effect: eso es lo que la regla de React prohíbe.
  const timerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const onQueryChange = (value: string) => {
    setQuery(value);
    setActive(0);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    const trimmed = value.trim();
    if (normalizeSearch(trimmed).length < 3) {
      // Sólo desde tres letras se busca cliente.
      setDebounced("");
      setClients([]);
      setClientsLoading(false);
      return;
    }
    setClientsLoading(true);
    timerRef.current = window.setTimeout(() => setDebounced(trimmed), 250);
  };

  useEffect(() => {
    if (!debounced) return;
    let alive = true;
    const controller = new AbortController();
    fetch(
      `/api/admin/clients?search=${encodeURIComponent(debounced)}&category=&offset=0`,
      { signal: controller.signal },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data: unknown) => {
        if (!alive) return;
        if (!Array.isArray(data)) {
          setClients([]);
          return;
        }
        setClients(
          data
            .slice(0, 5)
            .map((row) => {
              const record = row as Record<string, unknown>;
              const fullName = String(record.fullName ?? record.full_name ?? "");
              return { fullName };
            })
            .filter((hit) => hit.fullName),
        );
      })
      .catch(() => {
        if (alive) setClients([]);
      })
      .finally(() => {
        if (alive) setClientsLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [debounced]);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(total - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (safeActive < results.length) {
        go(`${locale}${results[safeActive].href}`);
      } else {
        const hit = clients[safeActive - results.length];
        if (hit) go(`/${locale}/panel/clientes?q=${encodeURIComponent(hit.fullName)}`);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-night/60 px-4 pt-[12vh] print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Buscar en el panel"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="size-4 shrink-0 text-fog" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Buscar sección, función o cliente…"
            aria-label="Buscar en el panel"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink outline-none placeholder:text-fog"
          />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[0.625rem] font-semibold text-fog sm:block">
            Esc
          </kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2" aria-label="Resultados">
          {results.map((entry, i) => (
            <li key={entry.id}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(`${locale}${entry.href}`)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                  i === safeActive ? "bg-brand/10" : "hover:bg-cloud",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.875rem] font-semibold text-ink">
                    {entry.label}
                  </span>
                  {entry.group ? (
                    <span className="block truncate text-[0.6875rem] text-fog">
                      {entry.group}
                    </span>
                  ) : null}
                </span>
                <CornerDownLeft className="size-3.5 text-fog" aria-hidden="true" />
              </button>
            </li>
          ))}
          {clients.map((hit, i) => {
            const index = results.length + i;
            return (
              <li key={`client-${hit.fullName}-${i}`}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(index)}
                  onClick={() =>
                    go(`/${locale}/panel/clientes?q=${encodeURIComponent(hit.fullName)}`)
                  }
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                    index === safeActive ? "bg-brand/10" : "hover:bg-cloud",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.875rem] font-semibold text-ink">
                      {hit.fullName}
                    </span>
                    <span className="block truncate text-[0.6875rem] text-fog">
                      Cliente
                    </span>
                  </span>
                  <UserRound className="size-3.5 text-fog" aria-hidden="true" />
                </button>
              </li>
            );
          })}
          {clientsLoading ? (
            <li className="px-3 py-2 text-[0.8125rem] text-fog">Buscando clientes…</li>
          ) : null}
          {total === 0 && !clientsLoading ? (
            <li className="px-3 py-4 text-center text-[0.8125rem] text-fog">
              Sin resultados para «{query}»
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

export default PanelCommandPalette;
