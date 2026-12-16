"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  NotebookPen,
  Plus,
  Printer,
  Square,
  Trash2,
  Wifi,
} from "lucide-react";
import {
  CONTINGENCY_KINDS,
  MAX_CONTINGENCY_ENTRIES,
  contingencyKindLabel,
  contingencyToCsv,
  createContingencyEntry,
  getContingencyServerSnapshot,
  getContingencySnapshot,
  saveContingencyEntries,
  subscribeContingency,
  summarizeContingency,
  type ContingencyKind,
} from "@/lib/contingency";
import { formatMoney } from "@/lib/finance/format-money";
import { siteConfig } from "@/config/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import {
  PrintableContingencySheet,
  type ReferencePlan,
} from "./printable-sheet";

interface ContingencyNotebookProps {
  variant: "offline" | "panel";
  locale: "es" | "en";
  plans?: readonly ReferencePlan[];
}

function subscribeOnline(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

function getOnlineSnapshot(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

export function ContingencyNotebook({
  variant,
  locale,
  plans = [],
}: ContingencyNotebookProps) {
  const isEn = locale === "en";
  const entries = useSyncExternalStore(
    subscribeContingency,
    getContingencySnapshot,
    getContingencyServerSnapshot,
  );
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    () => variant === "panel",
  );

  const [open, setOpen] = useState(variant === "panel");
  const [tab, setTab] = useState<"notebook" | "sheet">("notebook");
  const [printMode, setPrintMode] = useState<"blank" | "entries">(
    variant === "panel" ? "blank" : "entries",
  );
  const [pendingPrint, setPendingPrint] = useState(false);

  const [clientName, setClientName] = useState("");
  const [kind, setKind] = useState<ContingencyKind>("entrada");
  const [detail, setDetail] = useState("");
  const [amount, setAmount] = useState("0");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const summary = summarizeContingency(entries);

  useEffect(() => {
    if (!pendingPrint) return;
    const frame = window.requestAnimationFrame(() => {
      window.print();
      setPendingPrint(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingPrint]);

  function triggerPrint(mode: "blank" | "entries") {
    setPrintMode(mode);
    setPendingPrint(true);
  }

  function persist(next: typeof entries): boolean {
    const ok = saveContingencyEntries(next);
    if (!ok) {
      setStorageError(
        isEn
          ? "Could not save in this browser (private mode or full storage). Use the printed paper sheet instead."
          : "No se pudo guardar en este navegador (modo incógnito o almacenamiento lleno). Usá la hoja en papel.",
      );
      return false;
    }
    setStorageError(null);
    return true;
  }

  function handleSelectKind(nextKind: ContingencyKind) {
    setKind(nextKind);
    if (nextKind === "entrada" && amount === "") {
      setAmount("0");
    } else if (nextKind !== "entrada" && amount === "0") {
      setAmount("");
    }
  }

  function handleAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (entries.length >= MAX_CONTINGENCY_ENTRIES) {
      setFormError(
        isEn
          ? `Limit reached (${MAX_CONTINGENCY_ENTRIES} entries). Export or clear older ones first.`
          : `Se alcanzó el tope (${MAX_CONTINGENCY_ENTRIES} anotaciones). Descargá o limpiá las anteriores.`,
      );
      return;
    }
    const created = createContingencyEntry({
      clientName,
      kind,
      detail,
      amountNio: amount === "" ? 0 : amount,
      note,
    });
    if (!created.ok) {
      setFormError(
        created.error === "name"
          ? isEn
            ? "Enter the client name (at least 2 characters)."
            : "Escribí el nombre del cliente (mínimo 2 letras)."
          : isEn
            ? "Enter a valid amount in NIO (0 or higher)."
            : "Ingresá un monto válido en córdobas (0 o mayor).",
      );
      return;
    }
    if (persist([created.entry, ...entries])) {
      setClientName("");
      setDetail("");
      setNote("");
      setAmount(kind === "entrada" ? "0" : "");
      setConfirmClearAll(false);
    }
  }

  function toggleReconciled(id: string) {
    persist(
      entries.map((entry) =>
        entry.id === id ? { ...entry, reconciled: !entry.reconciled } : entry,
      ),
    );
  }

  function removeEntry(id: string) {
    persist(entries.filter((entry) => entry.id !== id));
  }

  function clearReconciled() {
    persist(entries.filter((entry) => !entry.reconciled));
    setConfirmClearAll(false);
  }

  function clearAll() {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      return;
    }
    if (persist([])) {
      setConfirmClearAll(false);
    }
  }

  function downloadCsv() {
    const csv = contingencyToCsv(entries, locale);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `${siteConfig.fileSlug}-Contingencia-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const notebookBody = (
    <div className="space-y-5 text-left">
      {/* Aviso de vuelta de conexión en /offline */}
      {variant === "offline" && isOnline ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-[0.8125rem] text-emerald-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <Wifi className="size-4 shrink-0" aria-hidden="true" />
            {isEn
              ? "Connection is back. Open the panel to enter your notes into the system."
              : "¡Volvió la conexión! Abrí el panel para pasar tus anotaciones al sistema."}
          </span>
          <Link
            href={`/${locale}/panel/contingencia`}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1.5 text-[0.75rem] font-bold text-neutral-950 transition-opacity hover:opacity-90"
          >
            {isEn ? "Open panel" : "Ir al panel"}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {/* Advertencia honesta de límites */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-[0.8125rem] leading-relaxed text-amber-100">
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-amber-400"
          aria-hidden="true"
        />
        <p>
          {isEn
            ? "Temporary device-only notepad (no password while offline). It does NOT record real payments or check memberships/stock. Write only name, item and NIO amount — no sensitive data. Once online, enter each row into the panel and check it off."
            : "Libreta temporal guardada sólo en este navegador y sin contraseña mientras no hay red. NO cobra de verdad ni revisa vigencias o stock. Anotá únicamente nombre, concepto y monto en C$ (sin datos sensibles). Al volver el internet, pasá cada fila al panel antes de cerrar caja."}
        </p>
      </div>

      {/* Accesos rápidos en el panel */}
      {variant === "panel" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[0.75rem] font-semibold tracking-wider text-fog uppercase">
            {isEn ? "Enter into:" : "Pasar a:"}
          </span>
          {[
            {
              href: `/${locale}/panel/clientes`,
              label: isEn ? "Clients / Check-in" : "Clientes / Entradas",
            },
            {
              href: `/${locale}/panel/ventas/presencial`,
              label: isEn ? "Front-desk sales" : "Venta presencial",
            },
            {
              href: `/${locale}/panel/caja`,
              label: isEn ? "Cash register" : "Caja",
            },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1.5 text-[0.75rem] font-semibold text-mist transition-colors hover:border-brand/50 hover:text-ink"
            >
              {item.label}
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          ))}
        </div>
      ) : null}

      {/* Resumen */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <StatBox
          label={isEn ? "Pending" : "Pendientes"}
          value={String(summary.pending)}
          accent={summary.pending > 0}
        />
        <StatBox
          label={isEn ? "Pending C$" : "Pendiente C$"}
          value={formatMoney(summary.pendingNio, "NIO")}
        />
        <StatBox
          label={isEn ? "Total C$" : "Total anotado"}
          value={formatMoney(summary.totalNio, "NIO")}
        />
      </div>

      {/* Formulario rápido */}
      <form
        onSubmit={handleAdd}
        noValidate
        className="space-y-4 rounded-2xl border border-line bg-card p-4 sm:p-5"
      >
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={isEn ? "Type" : "Tipo"}>
          {CONTINGENCY_KINDS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => handleSelectKind(option)}
              aria-pressed={kind === option}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[0.75rem] font-semibold transition-colors",
                kind === option
                  ? "border-brand bg-brand text-onbrand"
                  : "border-line bg-paper text-mist hover:border-brand/50 hover:text-ink",
              )}
            >
              {contingencyKindLabel(option, locale)}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={isEn ? "Client name" : "Nombre del cliente"}
            placeholder={isEn ? "e.g. Maria Lopez" : "Ej. María López"}
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            maxLength={120}
            required
          />
          <Input
            label={isEn ? "Amount paid (C$)" : "Monto pagado (C$)"}
            type="text"
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <Input
            label={isEn ? "Detail (optional)" : "Detalle (opcional)"}
            placeholder={
              kind === "entrada"
                ? isEn
                  ? "e.g. Monthly member"
                  : "Ej. Mensualidad activa / pase del día"
                : kind === "plan"
                  ? isEn
                    ? "e.g. Gym monthly"
                    : "Ej. Gimnasio mensual"
                  : kind === "producto"
                    ? isEn
                      ? "e.g. 1 water bottle"
                      : "Ej. 1 agua, 1 scoop"
                    : isEn
                      ? "Description"
                      : "Descripción breve"
            }
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            maxLength={160}
          />
          <Input
            label={isEn ? "Note (optional)" : "Nota (opcional)"}
            placeholder={isEn ? "e.g. Change owed" : "Ej. Pagó con C$ 1,000"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={240}
          />
        </div>

        {formError ? (
          <p role="alert" className="text-[0.8125rem] font-medium text-alert">
            {formError}
          </p>
        ) : null}
        {storageError ? (
          <p role="alert" className="text-[0.8125rem] font-medium text-alert">
            {storageError}
          </p>
        ) : null}

        <Button type="submit" className="w-full sm:w-auto">
          <Plus className="size-4" aria-hidden="true" />
          {isEn ? "Add note" : "Anotar en libreta"}
        </Button>
      </form>

      {/* Lista de anotaciones */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[0.875rem] font-bold tracking-wide text-ink uppercase">
            {isEn ? "Saved on this device" : "Anotaciones en este dispositivo"} (
            {entries.length})
          </h3>

          <div className="flex flex-wrap gap-2">
            {entries.length > 0 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={downloadCsv}
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  CSV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => triggerPrint("entries")}
                >
                  <Printer className="size-3.5" aria-hidden="true" />
                  {isEn ? "Print list" : "Imprimir lista"}
                </Button>
              </>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => triggerPrint("blank")}
            >
              <FileText className="size-3.5" aria-hidden="true" />
              {isEn ? "Blank sheet" : "Hoja en blanco"}
            </Button>
          </div>
        </div>

        {entries.length === 0 ? (
          <p className="rounded-2xl border border-line bg-card px-4 py-8 text-center text-[0.8125rem] text-fog">
            {isEn
              ? "No entries yet. Use the form above when the internet is down."
              : "Todavía no hay anotaciones. Usá el formulario de arriba cuando no haya internet."}
          </p>
        ) : (
          <ul className="space-y-2">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className={cn(
                  "flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                  entry.reconciled
                    ? "border-line/70 bg-paper/50 opacity-70"
                    : "border-line bg-card",
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleReconciled(entry.id)}
                  aria-label={
                    entry.reconciled
                      ? isEn
                        ? `Mark ${entry.clientName} as pending`
                        : `Marcar a ${entry.clientName} como pendiente`
                      : isEn
                        ? `Mark ${entry.clientName} as entered in system`
                        : `Marcar a ${entry.clientName} como pasado al sistema`
                  }
                  className="mt-0.5 shrink-0 text-mist transition-colors hover:text-brand"
                >
                  {entry.reconciled ? (
                    <CheckSquare className="size-5 text-emerald-400" />
                  ) : (
                    <Square className="size-5" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p
                      className={cn(
                        "truncate text-[0.875rem] font-semibold text-ink",
                        entry.reconciled && "line-through",
                      )}
                    >
                      {entry.clientName}
                    </p>
                    <span className="shrink-0 font-mono text-[0.8125rem] font-bold text-ink">
                      {formatMoney(entry.amountNio, "NIO")}
                    </span>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.75rem] text-fog">
                    <span className="font-mono">{entry.time}</span>
                    <span>·</span>
                    <span className="font-medium text-mist">
                      {contingencyKindLabel(entry.kind, locale)}
                    </span>
                    {entry.detail ? (
                      <>
                        <span>·</span>
                        <span className="break-words">{entry.detail}</span>
                      </>
                    ) : null}
                  </p>
                  {entry.note ? (
                    <p className="mt-1 break-words text-[0.75rem] text-fog/90">
                      {entry.note}
                    </p>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => removeEntry(entry.id)}
                  aria-label={
                    isEn
                      ? `Delete ${entry.clientName}`
                      : `Eliminar anotación de ${entry.clientName}`
                  }
                  className="shrink-0 rounded-lg p-1.5 text-fog transition-colors hover:bg-alert/10 hover:text-alert"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {entries.length > 0 ? (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {summary.reconciled > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearReconciled}
              >
                {isEn
                  ? `Clear completed (${summary.reconciled})`
                  : `Limpiar ya pasados (${summary.reconciled})`}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearAll}
              className={confirmClearAll ? "border-alert text-alert" : undefined}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {confirmClearAll
                ? isEn
                  ? "Confirm delete all"
                  : "Confirmar borrar todo"
                : isEn
                  ? "Delete all"
                  : "Borrar todo"}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );

  if (variant === "offline") {
    return (
      <div className="mt-10 w-full max-w-2xl">
        <div className="print:hidden">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-2.5 text-[0.8125rem] font-semibold text-mist transition-colors hover:border-brand/50 hover:text-ink"
          >
            <NotebookPen className="size-4 text-brand" aria-hidden="true" />
            {isEn
              ? "Staff emergency notepad"
              : "Libreta de emergencia (recepción)"}
            {summary.pending > 0 ? (
              <span className="rounded-full bg-brand px-2 py-0.5 text-[0.6875rem] font-bold text-onbrand">
                {summary.pending}
              </span>
            ) : null}
            {open ? (
              <ChevronUp className="size-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4" aria-hidden="true" />
            )}
          </button>

          {open ? <div className="mt-5">{notebookBody}</div> : null}
        </div>

        <PrintableContingencySheet
          mode={printMode}
          entries={entries}
          plans={plans}
          locale={locale}
          activeForPrint
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Pestañas */}
      <div className="flex flex-wrap gap-2 print:hidden" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "notebook"}
          onClick={() => setTab("notebook")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[0.8125rem] font-semibold transition-colors",
            tab === "notebook"
              ? "border-brand bg-brand text-onbrand"
              : "border-line bg-card text-mist hover:border-brand/50 hover:text-ink",
          )}
        >
          <NotebookPen className="size-4" aria-hidden="true" />
          {isEn ? "Local notepad" : "Libreta local"}
          {summary.pending > 0 ? (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[0.6875rem] font-bold",
                tab === "notebook"
                  ? "bg-white/20 text-white"
                  : "bg-brand text-onbrand",
              )}
            >
              {summary.pending}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "sheet"}
          onClick={() => setTab("sheet")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[0.8125rem] font-semibold transition-colors",
            tab === "sheet"
              ? "border-brand bg-brand text-onbrand"
              : "border-line bg-card text-mist hover:border-brand/50 hover:text-ink",
          )}
        >
          <Printer className="size-4" aria-hidden="true" />
          {isEn ? "Printable paper sheet" : "Hoja imprimible (papel)"}
        </button>
      </div>

      {tab === "notebook" ? (
        <div className="print:hidden">{notebookBody}</div>
      ) : (
        <div className="space-y-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
            <p className="max-w-xl text-[0.8125rem] leading-relaxed text-fog">
              {isEn
                ? "Keep 2–3 printed copies at the front desk in case both internet and battery run out. You can also choose “Save as PDF” in the print dialog."
                : "Dejá 2 o 3 copias impresas en recepción por si se corta el internet y se agota la batería. En el diálogo de impresión también podés elegir «Guardar como PDF»."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => triggerPrint("blank")}>
                <Printer className="size-4" aria-hidden="true" />
                {isEn ? "Print blank sheet" : "Imprimir hoja en blanco"}
              </Button>
              {entries.length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => triggerPrint("entries")}
                >
                  <FileText className="size-4" aria-hidden="true" />
                  {isEn
                    ? `Print with notes (${entries.length})`
                    : `Imprimir con anotaciones (${entries.length})`}
                </Button>
              ) : null}
            </div>
          </div>

          <PrintableContingencySheet
            mode="blank"
            entries={entries}
            plans={plans}
            locale={locale}
            preview
          />
        </div>
      )}

      {/* Única copia activa para @media print */}
      <PrintableContingencySheet
        mode={printMode}
        entries={entries}
        plans={plans}
        locale={locale}
        activeForPrint
      />
    </div>
  );
}

function StatBox({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5",
        accent ? "border-brand/50 bg-brand-soft" : "border-line bg-card",
      )}
    >
      <p className="text-[0.6875rem] font-semibold tracking-wider text-fog uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 truncate font-mono text-[1rem] font-bold sm:text-[1.125rem]",
          accent ? "text-brand-300" : "text-ink",
        )}
      >
        {value}
      </p>
    </div>
  );
}
