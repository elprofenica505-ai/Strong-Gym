"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Loader2,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { CashierLiveClock } from "@/components/admin/cashier-live-clock";
import {
  CASH_NOTES_MAX,
  cashError,
  parseCashAmount,
} from "@/lib/finance/cash-session";
import {
  firstCashierName,
  type ManaguaClockParts,
} from "@/lib/finance/cashier-shift";

const QUICK_FLOATS = [
  { label: "C$0", value: "0" },
  { label: "C$500", value: "500" },
  { label: "C$1,000", value: "1000" },
  { label: "C$2,000", value: "2000" },
];

export type CashierGateStatus = "closed" | "other_user" | "error";

/**
 * Pantalla de bienvenida y bloqueo de turno para el rol Cajero.
 * - Cuando la caja está cerrada: muestra únicamente el saludo neón grande,
 *   el reloj en vivo (hora de Managua) y el botón directo para iniciar turno.
 * - Cuando otra persona dejó un turno abierto: bloquea el mostrador sin
 *   revelar montos ni ventas de ese turno.
 * - Si falló la consulta: cierra en modo seguro y permite reintentar (nunca
 *   cierra un turno abierto).
 */
export function CashierShiftGate({
  locale,
  fullName,
  status,
  initialClock,
  blockedByName,
  blockedOpenedAtLabel,
  errorCode,
}: {
  locale: "es" | "en";
  fullName: string | null | undefined;
  status: CashierGateStatus;
  initialClock: ManaguaClockParts;
  blockedByName?: string | null;
  blockedOpenedAtLabel?: string | null;
  errorCode?: string | null;
}) {
  const router = useRouter();
  const es = locale === "es";
  const firstName = firstCashierName(fullName);

  const [shiftLabel, setShiftLabel] = useState(initialClock.shiftLabel);
  const [greeting, setGreeting] = useState(initialClock.greeting);
  const [formOpen, setFormOpen] = useState(false);
  const [openingNio, setOpeningNio] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);

  const handleTick = useCallback((next: ManaguaClockParts) => {
    setShiftLabel((prev) => (prev === next.shiftLabel ? prev : next.shiftLabel));
    setGreeting((prev) => (prev === next.greeting ? prev : next.greeting));
  }, []);

  function handleRefresh() {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 1_500);
  }

  async function handleStartShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = parseCashAmount(openingNio.trim() === "" ? "0" : openingNio);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/admin/finance/cash", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          action: "open",
          requestId: crypto.randomUUID(),
          openNio: parsed.value,
          notes: notes.trim().slice(0, CASH_NOTES_MAX),
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; code?: string }
        | null;

      if (!response.ok) {
        const code = body?.code ?? "";
        if (code.includes("CASH_ALREADY_OPEN")) {
          setError(cashError("CASH_ALREADY_OPEN").message);
          router.refresh();
        } else {
          setError(
            body?.error ||
              (es
                ? "No se pudo abrir el turno. Revisá tu conexión e intentá de nuevo."
                : "Could not open shift. Check your connection and try again."),
          );
        }
        setBusy(false);
        return;
      }

      setOpened(true);
      router.refresh();
    } catch {
      setError(
        es
          ? "Se perdió la conexión al abrir el turno. Esperá un momento y volvé a intentar."
          : "Connection lost while opening the shift. Please try again.",
      );
      setBusy(false);
    }
  }

  return (
    <div
      data-panel-theme="cashier"
      className="cashier-gate-bg fixed inset-0 z-50 overflow-y-auto text-white"
    >
      {/* Fondo atmosférico de recepción obsidiana + LED carmesí */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <Image
          src="/images/cashier-dashboard-hero.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="cashier-photo-drift object-cover object-center opacity-35"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(8,8,11,0.52)_0%,rgba(6,6,8,0.88)_68%,rgba(4,4,6,0.97)_100%)]" />
        <div className="cashier-neon-grid absolute inset-0" />
        <div className="cashier-orb absolute -top-24 left-1/2 h-80 w-[34rem] -translate-x-1/2 rounded-full bg-brand/28 blur-[120px]" />
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#ff2a34] to-transparent shadow-[0_0_22px_rgba(255,42,52,0.95)]" />
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-[#d81a22]/80 to-transparent" />
      </div>

      {/* Barra superior mínima: marca y salidas de respaldo */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5">
        <div className="flex items-center gap-2.5">
          <Image
            src="/images/emblema.jpg"
            alt="Strong Fitness Gym"
            width={34}
            height={34}
            className="size-8 rounded-lg object-cover ring-1 ring-brand-300/45 shadow-[0_0_16px_rgba(255,42,52,0.5)] sm:size-9"
          />
          <span className="text-xs font-extrabold uppercase tracking-[0.22em] text-white/90">
            Strong Fitness Gym
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/${locale}/offline`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-md transition hover:border-brand-300/50 hover:text-white"
          >
            <WifiOff className="size-3.5 text-brand-300" aria-hidden="true" />
            <span className="hidden sm:inline">
              {es ? "Libreta offline" : "Offline pad"}
            </span>
          </Link>
          <Link
            href={`/${locale}/mi-cuenta`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-md transition hover:border-brand-300/50 hover:text-white"
          >
            <LogOut className="size-3.5 text-white/75" aria-hidden="true" />
            <span>{es ? "Salir" : "Account"}</span>
          </Link>
        </div>
      </header>

      {/* Escenario central: bienvenida neón + reloj gigante + botón directo */}
      <main className="relative z-10 mx-auto flex min-h-[calc(100dvh-4.75rem)] w-full max-w-3xl flex-col items-center justify-center px-5 pt-4 pb-14 text-center sm:px-8">
        {/* 1) Bienvenida neón */}
        <div className="inline-flex items-center gap-2 rounded-full border border-brand-300/40 bg-brand/15 px-4 py-1.5 text-[0.7rem] font-extrabold uppercase tracking-[0.24em] text-white shadow-[0_0_24px_rgba(255,42,52,0.4)] backdrop-blur-md sm:text-xs">
          <span
            className="size-2 rounded-full bg-[#ff333e] shadow-[0_0_12px_#ff333e]"
            aria-hidden="true"
          />
          <span suppressHydrationWarning>{shiftLabel}</span>
          <span className="text-white/40" aria-hidden="true">·</span>
          <span className="text-white/85">{es ? "Cajero" : "Cashier"}</span>
        </div>

        <h1 className="display-xl mt-6 text-[clamp(2.5rem,7.8vw,5.25rem)] font-black uppercase leading-[0.96] tracking-[-0.03em]">
          <span className="cashier-neon-title block">
            {es
              ? firstName
                ? "¡Bienvenida,"
                : "¡Bienvenida!"
              : firstName
                ? "Welcome,"
                : "Welcome!"}
          </span>
          {firstName ? (
            <span className="cashier-neon-accent mt-1 block">{firstName}!</span>
          ) : null}
        </h1>

        <p
          suppressHydrationWarning
          className="mt-4 max-w-lg text-sm font-medium text-white/75 sm:text-base"
        >
          {status === "closed"
            ? es
              ? `¡${greeting}! Iniciá tu turno para abrir el mostrador y registrar cobros.`
              : `${greeting}! Start your shift to open the desk and take payments.`
            : status === "other_user"
              ? es
                ? `¡${greeting}! Antes de iniciar tu turno debe cerrarse el anterior.`
                : `${greeting}! The previous shift must be closed before starting yours.`
              : es
                ? "Verificando el estado de tu turno…"
                : "Checking your shift status…"}
        </p>

        {/* 2) Reloj grande en vivo (Managua) */}
        <div className="cashier-neon-frame mt-8 w-full max-w-2xl rounded-3xl px-6 py-7 sm:mt-10 sm:px-10 sm:py-9">
          <CashierLiveClock
            variant="hero"
            locale={locale}
            initialParts={initialClock}
            onTick={handleTick}
          />
        </div>

        {/* 3) Acción principal */}
        <div className="mt-8 w-full max-w-md sm:mt-10">
          {status === "closed" ? (
            opened ? (
              <div className="cashier-neon-frame flex items-center justify-center gap-3 rounded-2xl px-6 py-5 text-base font-bold text-white">
                <Loader2 className="size-5 animate-spin text-brand-300" aria-hidden="true" />
                <span>{es ? "Turno abierto. Entrando al mostrador…" : "Shift opened. Entering desk…"}</span>
              </div>
            ) : !formOpen ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setFormOpen(true);
                }}
                className="cashier-btn-neon cashier-btn-neon-pulse inline-flex min-h-16 w-full cursor-pointer items-center justify-center gap-3 rounded-2xl px-10 py-5 text-lg font-black uppercase tracking-[0.08em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-4 focus-visible:ring-offset-[#060608] sm:min-h-[4.5rem] sm:text-xl"
              >
                <Play className="size-6 fill-current" aria-hidden="true" />
                <span>{es ? "Iniciar turno" : "Start shift"}</span>
              </button>
            ) : (
              <form
                onSubmit={handleStartShift}
                className="cashier-neon-frame rounded-3xl p-6 text-left sm:p-7"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold uppercase tracking-[0.06em] text-white">
                    {es ? "Abrir turno de caja" : "Open cash shift"}
                  </h2>
                  <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[0.6875rem] font-semibold text-white/80">
                    {shiftLabel}
                  </span>
                </div>

                <label className="mt-4 block">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
                    {es ? "Fondo inicial en caja (C$)" : "Opening cash float (C$)"}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={openingNio}
                    onChange={(event) => setOpeningNio(event.target.value)}
                    placeholder="0.00"
                    disabled={busy}
                    className="mt-2 w-full rounded-xl border border-white/20 bg-black/65 px-4 py-3.5 text-2xl font-extrabold text-white tabular-nums placeholder:text-white/30 focus:border-brand-300 focus:outline-none focus:ring-2 focus:ring-brand/45 disabled:opacity-60"
                  />
                </label>

                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {QUICK_FLOATS.map((chip) => (
                    <button
                      key={chip.value}
                      type="button"
                      disabled={busy}
                      onClick={() => setOpeningNio(chip.value)}
                      className={`min-h-9 cursor-pointer rounded-lg border px-2 text-xs font-bold tabular-nums transition ${
                        openingNio === chip.value
                          ? "border-brand-300 bg-brand/25 text-white shadow-[0_0_12px_rgba(255,42,52,0.45)]"
                          : "border-white/12 bg-white/5 text-white/80 hover:border-brand-300/50 hover:text-white"
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                <label className="mt-4 block">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
                    {es ? "Nota del turno (opcional)" : "Shift note (optional)"}
                  </span>
                  <input
                    type="text"
                    maxLength={CASH_NOTES_MAX}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder={
                      es ? `Ej. ${shiftLabel}, caja revisada` : `e.g. ${shiftLabel}`
                    }
                    disabled={busy}
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-brand-300 focus:outline-none focus:ring-2 focus:ring-brand/40 disabled:opacity-60"
                  />
                </label>

                {error ? (
                  <p
                    role="alert"
                    className="mt-4 rounded-xl border border-brand-300/50 bg-brand/20 px-3.5 py-2.5 text-xs font-medium text-white"
                  >
                    {error}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={busy}
                  className="cashier-btn-neon mt-5 inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl px-6 py-3.5 text-sm font-black uppercase tracking-[0.08em] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {busy ? (
                    <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="size-4 fill-current" aria-hidden="true" />
                  )}
                  <span>
                    {busy
                      ? es
                        ? "Abriendo turno…"
                        : "Opening shift…"
                      : es
                        ? "Confirmar e iniciar turno"
                        : "Confirm & start shift"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFormOpen(false);
                    setError(null);
                  }}
                  className="mt-2.5 inline-flex min-h-9 w-full cursor-pointer items-center justify-center rounded-lg text-xs font-semibold text-white/65 transition hover:text-white"
                >
                  {es ? "Cancelar" : "Cancel"}
                </button>
              </form>
            )
          ) : status === "other_user" ? (
            <div className="cashier-neon-frame rounded-3xl p-6 text-center sm:p-7">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-brand-300/45 bg-brand/20 text-brand-300 shadow-[0_0_24px_rgba(255,42,52,0.45)]">
                <Lock className="size-6" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-lg font-extrabold text-white">
                {es ? "Hay un turno abierto sin cerrar" : "Another shift is still open"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                {es ? (
                  <>
                    Abierto por{" "}
                    <strong className="font-bold text-white">
                      {blockedByName || "otra persona"}
                    </strong>
                    {blockedOpenedAtLabel ? ` a las ${blockedOpenedAtLabel}` : ""}.
                    Para proteger cada turno no se muestran sus montos ni cobros.
                  </>
                ) : (
                  <>
                    Opened by{" "}
                    <strong className="font-bold text-white">
                      {blockedByName || "another cashier"}
                    </strong>
                    {blockedOpenedAtLabel ? ` at ${blockedOpenedAtLabel}` : ""}.
                    No amounts from that shift are displayed.
                  </>
                )}
              </p>
              <p className="mt-2 text-xs text-white/60">
                {es
                  ? "Pedile que cierre su turno y haga su arqueo, o avisale a administración."
                  : "Ask them to close their shift or notify an administrator."}
              </p>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="cashier-btn-neon mt-5 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold uppercase tracking-[0.06em]"
              >
                <RefreshCw
                  className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>{es ? "Comprobar de nuevo" : "Check again"}</span>
              </button>
            </div>
          ) : (
            <div className="cashier-neon-frame rounded-3xl p-6 text-center sm:p-7">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-brand-300/45 bg-brand/20 text-brand-300">
                <AlertTriangle className="size-6" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-lg font-extrabold text-white">
                {es
                  ? "No pudimos verificar tu turno"
                  : "Could not verify your shift"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/75">
                {es
                  ? "Si ya tenías un turno abierto, NO se cerró. Por seguridad reintentá antes de registrar cobros."
                  : "If your shift was open, it was NOT closed. Please retry before taking payments."}
              </p>
              {errorCode ? (
                <p className="mt-2 font-mono text-[0.7rem] text-white/50">{errorCode}</p>
              ) : null}
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="cashier-btn-neon mt-5 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold uppercase tracking-[0.06em]"
              >
                <RefreshCw
                  className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>{es ? "Reintentar" : "Retry"}</span>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
