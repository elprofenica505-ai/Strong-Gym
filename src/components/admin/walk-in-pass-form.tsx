"use client";

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Info,
  ReceiptText,
  RefreshCw,
  Ticket,
  UserPlus,
} from "lucide-react";
import { useCrmResource } from "@/components/crm/use-crm-resource";
import { crmRequest } from "@/lib/crm/request";
import { DEFAULT_FX } from "@/lib/finance/accounts";
import { formatMoney } from "@/lib/finance/format-money";
import {
  financeOptionsSchema,
  findWalkInDayPass,
  movementResultSchema,
  movementSchema,
  type FinanceOptions,
  type MovementIntent,
} from "@/lib/finance/movements";

const STORAGE_KEY = "strong-gym:finance-v1:walk_in_income";
const STORAGE_EVENT = "strong-gym:finance-pending:walk_in_income";
const QUICK_BILLS = [100, 200, 500, 1000] as const;

type WalkInIntent = Extract<MovementIntent, { kind: "walk_in_income" }>;

const validateOptions = (data: unknown) =>
  financeOptionsSchema.safeParse(data).success;

function subscribePending(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(STORAGE_EVENT, onStoreChange);
  };
}

function readPendingRaw(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parsePending(raw: string | null): WalkInIntent | null {
  if (!raw) return null;
  try {
    const parsed = movementSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.kind === "walk_in_income"
      ? parsed.data
      : null;
  } catch {
    return null;
  }
}

function savePending(intent: WalkInIntent) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(intent));
  window.dispatchEvent(new window.Event(STORAGE_EVENT));
}

function clearPending() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new window.Event(STORAGE_EVENT));
  } catch {
    // Si el almacenamiento no responde, el usuario ya puede continuar con el resultado.
  }
}

function parseMoneyInput(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

/**
 * Cobro rápido de pase del día para visitantes de paso sin crear ficha CRM.
 * Valida la tarifa oficial vigente contra `finance_options` en el servidor y
 * reutiliza `finance_record_movement` con `p_client = null`, manteniendo el
 * turno obligatorio, aislamiento entre turnos, cálculo de vuelto e idempotencia.
 */
export function WalkInPassForm({ locale }: { locale: string }) {
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const { data: options, error: loadError, loading } =
    useCrmResource<FinanceOptions>(
      "/api/admin/finance",
      revision,
      true,
      validateOptions,
    );

  const pendingRaw = useSyncExternalStore(
    subscribePending,
    readPendingRaw,
    () => null,
  );
  const pending = useMemo(() => parsePending(pendingRaw), [pendingRaw]);

  const [visitorName, setVisitorName] = useState("");
  const [selectedMethod, setSelectedMethod] = useState("");
  const [selectedAccount, setSelectedAccount] = useState("");
  const [cashText, setCashText] = useState("");
  const [fxText, setFxText] = useState(DEFAULT_FX.toFixed(2));
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [confirmed, setConfirmed] = useState<{
    id: string;
    amount: number;
    visitor?: string;
    cashReceived?: number;
    changeGiven?: number;
    planName: string;
  } | null>(null);
  const submitLock = useRef(false);

  const nioMethods = useMemo(
    () => (options?.methods ?? []).filter((m) => m.accepts_nio),
    [options],
  );
  const nioAccounts = useMemo(
    () => (options?.accounts ?? []).filter((a) => a.currency === "NIO"),
    [options],
  );
  const dayPass = useMemo(
    () => (options ? findWalkInDayPass(options.plans) : null),
    [options],
  );

  const activeMethod = useMemo(() => {
    if (selectedMethod && nioMethods.some((m) => m.id === selectedMethod)) {
      return selectedMethod;
    }
    if (pending && nioMethods.some((m) => m.id === pending.method)) {
      return pending.method;
    }
    return nioMethods.length === 1 ? nioMethods[0].id : (nioMethods[0]?.id ?? "");
  }, [nioMethods, pending, selectedMethod]);

  const activeAccount = useMemo(() => {
    if (selectedAccount && nioAccounts.some((a) => a.id === selectedAccount)) {
      return selectedAccount;
    }
    if (pending && nioAccounts.some((a) => a.id === pending.account)) {
      return pending.account;
    }
    return nioAccounts.length === 1
      ? nioAccounts[0].id
      : (nioAccounts[0]?.id ?? "");
  }, [nioAccounts, pending, selectedAccount]);

  const parsedCash = parseMoneyInput(cashText);
  const changePreview =
    dayPass && parsedCash !== null
      ? Math.round((parsedCash - dayPass.amount) * 100) / 100
      : null;

  const sendIntent = useCallback(
    async (intent: WalkInIntent, planName: string) => {
      if (submitLock.current) return;
      submitLock.current = true;
      setBusy(true);
      setErrorMessage("");
      setConfirmed(null);
      try {
        try {
          savePending(intent);
        } catch {
          setErrorMessage(
            "No se pudo guardar la referencia local. No se envió el cobro; revisá el almacenamiento del navegador.",
          );
          return;
        }
        const raw = await crmRequest<unknown>("/api/admin/finance", intent);
        const parsed = movementResultSchema.safeParse(raw);
        if (!parsed.success) {
          throw new Error(
            "El servidor no devolvió un comprobante válido; revisá Movimientos de caja antes de reintentar.",
          );
        }
        clearPending();
        const changeGiven =
          intent.cashReceived !== undefined
            ? Math.round((intent.cashReceived - intent.amount) * 100) / 100
            : undefined;
        setConfirmed({
          id: parsed.data.id,
          amount: intent.amount,
          visitor: intent.visitorName,
          cashReceived: intent.cashReceived,
          changeGiven,
          planName,
        });
        setVisitorName("");
        setCashText("");
        router.refresh();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "No se pudo confirmar el cobro. Conservá el intento y revisá Caja antes de repetir.";
        setErrorMessage(msg);
      } finally {
        submitLock.current = false;
        setBusy(false);
      }
    },
    [router],
  );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!dayPass || busy) return;
    setErrorMessage("");

    if (!activeMethod || !activeAccount) {
      setErrorMessage("Elegí un método de pago y una cuenta en córdobas.");
      return;
    }

    const trimmedCash = cashText.trim();
    let cashReceived: number | undefined;
    if (trimmedCash) {
      const value = Number(trimmedCash);
      if (!Number.isFinite(value) || value <= 0) {
        setErrorMessage("Ingresá un monto de efectivo válido o dejá el campo vacío.");
        return;
      }
      if (Math.round(value * 100) / 100 !== value) {
        setErrorMessage("El efectivo recibido debe tener como máximo dos decimales.");
        return;
      }
      if (Math.round(value * 100) < Math.round(dayPass.amount * 100)) {
        setErrorMessage(
          `El efectivo recibido debe ser al menos ${formatMoney(dayPass.amount, "NIO")}.`,
        );
        return;
      }
      cashReceived = value;
    }

    const fxValue = Number(fxText.trim());
    if (!Number.isFinite(fxValue) || fxValue <= 0 || fxValue > 10000) {
      setErrorMessage("Ingresá una tasa NIO/USD válida.");
      return;
    }

    const cleanVisitor = visitorName.trim();
    const concept = (
      cleanVisitor
        ? `${dayPass.name} (visitante sin ficha) — ${cleanVisitor}`
        : `${dayPass.name} (visitante sin ficha)`
    ).slice(0, 200);

    const candidate = {
      kind: "walk_in_income" as const,
      requestId: pending?.requestId ?? crypto.randomUUID(),
      amount: dayPass.amount,
      currency: "NIO" as const,
      method: activeMethod,
      account: activeAccount,
      concept,
      fx: Math.round(fxValue * 10000) / 10000,
      ...(cleanVisitor ? { visitorName: cleanVisitor } : {}),
      ...(cashReceived !== undefined ? { cashReceived } : {}),
    };

    const parsed = movementSchema.safeParse(candidate);
    if (!parsed.success || parsed.data.kind !== "walk_in_income") {
      setErrorMessage(
        "Revisá los datos del cobro antes de confirmar. No se guardó ningún movimiento.",
      );
      return;
    }

    const accountLabel =
      nioAccounts.find((a) => a.id === activeAccount)?.name ?? activeAccount;
    const cashLine =
      cashReceived !== undefined
        ? ` Recibís ${formatMoney(cashReceived, "NIO")} y entregás ${formatMoney(cashReceived - dayPass.amount, "NIO")} de vuelto.`
        : "";
    const ok = window.confirm(
      `¿Registrar ${dayPass.name} sin ficha por ${formatMoney(dayPass.amount, "NIO")} en ${accountLabel}?${cleanVisitor ? ` Referencia: ${cleanVisitor}.` : ""}${cashLine} No se creará ficha de cliente ni vigencia.`,
    );
    if (!ok) return;

    void sendIntent(parsed.data, dayPass.name);
  }

  function handleRetryPending() {
    if (!pending || busy) return;
    void sendIntent(pending, dayPass?.name ?? "Pase del día");
  }

  const prefix = `/${locale}/panel`;

  if (loading && !options) {
    return (
      <div className="rounded-3xl border border-line bg-card p-6 text-sm text-fog">
        Cargando tarifa vigente del pase del día y cuentas disponibles…
      </div>
    );
  }

  if (loadError && !options) {
    return (
      <div className="rounded-3xl border border-brand/40 bg-card p-6">
        <p className="text-sm font-semibold text-ink">
          No se pudieron cargar las opciones de cobro.
        </p>
        <p className="mt-1 text-sm text-fog">{loadError}</p>
        <button
          type="button"
          onClick={() => setRevision((r) => r + 1)}
          className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-onbrand transition hover:bg-brand-600"
        >
          <RefreshCw className="size-4" aria-hidden="true" /> Reintentar
        </button>
      </div>
    );
  }

  if (options && !options.writes_enabled) {
    return (
      <div className="rounded-3xl border border-brand/40 bg-card p-6 text-sm text-fog">
        <p className="font-semibold text-ink">
          El registro de cobros está pausado por revisión técnica.
        </p>
        <p className="mt-1">
          Avisá a administración antes de intentar cobrar; no se guardó ningún movimiento.
        </p>
      </div>
    );
  }

  if (options && !dayPass) {
    return (
      <div className="rounded-3xl border border-brand/40 bg-card p-6 text-sm text-fog">
        <p className="font-semibold text-ink">
          No hay una tarifa de pase del día publicada en córdobas.
        </p>
        <p className="mt-1">
          Un administrador debe activar el plan de sesión o pase del día con precio en NIO en{" "}
          <Link
            href={`${prefix}/administracion/tarifas`}
            className="font-semibold text-brand-300 underline underline-offset-2"
          >
            Tarifas
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
      <div className="space-y-5">
        {pending && !busy ? (
          <div
            role="alert"
            className="rounded-2xl border border-brand/45 bg-brand/10 p-4 text-sm"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 size-5 shrink-0 text-brand-300"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="font-semibold text-ink">
                  Hay un cobro pendiente de confirmar ({formatMoney(pending.amount, "NIO")})
                </p>
                <p className="text-xs leading-relaxed text-fog">
                  Si se cortó la conexión, revisá primero{" "}
                  <Link
                    href={`${prefix}/caja?vista=movimientos`}
                    className="font-semibold text-brand-300 underline underline-offset-2"
                  >
                    Movimientos de caja
                  </Link>
                  . Reintentar usa la misma referencia para no cobrar doble.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleRetryPending}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-xs font-semibold text-onbrand transition hover:bg-brand-600"
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    Reintentar el mismo cobro
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPending();
                      setErrorMessage("");
                    }}
                    className="inline-flex min-h-10 items-center rounded-full border border-line bg-card px-4 text-xs font-semibold text-mist transition hover:border-brand hover:text-ink"
                  >
                    Ya revisé Caja · descartar intento
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {confirmed ? (
          <div
            role="status"
            className="rounded-3xl border border-emerald-500/45 bg-emerald-500/10 p-6"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 size-6 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold tracking-wider text-emerald-300 uppercase">
                  Cobro registrado en tu turno
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-ink">
                  {confirmed.planName} · {formatMoney(confirmed.amount, "NIO")}
                </h2>
                {confirmed.visitor ? (
                  <p className="mt-1 text-sm text-mist">
                    Referencia: <strong className="text-ink">{confirmed.visitor}</strong>
                  </p>
                ) : null}
                {confirmed.cashReceived !== undefined &&
                confirmed.changeGiven !== undefined ? (
                  <div className="mt-3 max-w-md rounded-xl border border-emerald-500/50 bg-emerald-500/10 p-3 sm:p-4">
                    <p className="text-xs font-bold tracking-wider text-emerald-300 uppercase">
                      Vuelto a entregar
                    </p>
                    <p className="mt-0.5 text-2xl font-black leading-tight text-emerald-300 sm:text-3xl">
                      {formatMoney(confirmed.changeGiven, "NIO")}
                    </p>
                    <p className="mt-1 text-sm text-mist">
                      Efectivo recibido: {formatMoney(confirmed.cashReceived, "NIO")}
                    </p>
                  </div>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    href={`${prefix}/comprobantes/${confirmed.id}`}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-onbrand transition hover:bg-brand-600"
                  >
                    <ReceiptText className="size-4" aria-hidden="true" />
                    Abrir comprobante
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmed(null);
                      setErrorMessage("");
                    }}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition hover:border-brand"
                  >
                    <Ticket className="size-4" aria-hidden="true" />
                    Cobrar otro pase
                  </button>
                  <Link
                    href={`${prefix}/caja?vista=movimientos`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-card px-4 text-sm font-semibold text-mist transition hover:border-brand hover:text-ink"
                  >
                    Ver movimientos <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {dayPass ? (
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-3xl border border-brand/30 bg-card p-5 shadow-[0_0_32px_rgba(216,26,34,0.08)] sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand/35 bg-gradient-to-r from-brand/15 via-brand/8 to-transparent p-4 sm:p-5">
              <div>
                <p className="text-xs font-semibold tracking-wider text-brand-300 uppercase">
                  Tarifa oficial vigente · Sin ficha
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
                  {dayPass.name}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-fog">Importe fijo</p>
                <p className="font-display text-3xl font-extrabold text-ink sm:text-4xl">
                  {formatMoney(dayPass.amount, "NIO")}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="walkin-visitor"
                className="block text-sm font-semibold text-ink"
              >
                Nombre o referencia <span className="font-normal text-fog">(opcional)</span>
              </label>
              <input
                id="walkin-visitor"
                type="text"
                maxLength={80}
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                disabled={busy}
                placeholder="Ej.: Carlos · primera visita"
                className="min-h-11 w-full rounded-xl border border-line bg-paper px-3.5 text-sm text-ink placeholder:text-fog/70 focus:border-brand focus:outline-none"
              />
              <p className="text-xs text-fog">
                Solo aparece en el concepto del recibo para tu control en turno. No crea ficha de cliente.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="walkin-method"
                  className="block text-sm font-semibold text-ink"
                >
                  Método de pago
                </label>
                <select
                  id="walkin-method"
                  value={activeMethod}
                  onChange={(e) => setSelectedMethod(e.target.value)}
                  disabled={busy || nioMethods.length === 0}
                  required
                  className="min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  {nioMethods.map((method) => (
                    <option key={method.id} value={method.id}>
                      {method.name_es}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="walkin-account"
                  className="block text-sm font-semibold text-ink"
                >
                  Cuenta receptora
                </label>
                <select
                  id="walkin-account"
                  value={activeAccount}
                  onChange={(e) => setSelectedAccount(e.target.value)}
                  disabled={busy || nioAccounts.length === 0}
                  required
                  className="min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  {nioAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
              <div className="space-y-2">
                <label
                  htmlFor="walkin-cash"
                  className="flex items-center gap-1.5 text-sm font-semibold text-ink"
                >
                  <Banknote className="size-4 text-brand-300" aria-hidden="true" />
                  Efectivo recibido <span className="font-normal text-fog">(opcional)</span>
                </label>
                <input
                  id="walkin-cash"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={dayPass.amount}
                  value={cashText}
                  onChange={(e) => setCashText(e.target.value)}
                  disabled={busy}
                  placeholder={`Mínimo ${dayPass.amount.toFixed(2)}`}
                  className="min-h-11 w-full rounded-xl border border-line bg-paper px-3.5 text-sm text-ink placeholder:text-fog/70 focus:border-brand focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setCashText(dayPass.amount.toFixed(2))}
                    className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-mist transition hover:border-brand hover:text-ink"
                  >
                    Exacto ({formatMoney(dayPass.amount, "NIO")})
                  </button>
                  {QUICK_BILLS.filter((bill) => bill > dayPass.amount).map(
                    (bill) => (
                      <button
                        key={bill}
                        type="button"
                        disabled={busy}
                        onClick={() => setCashText(String(bill))}
                        className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-mist transition hover:border-brand hover:text-ink"
                      >
                        C${bill}
                      </button>
                    ),
                  )}
                </div>
                {changePreview !== null ? (
                  <div
                    aria-live="polite"
                    role="status"
                    className={`rounded-xl border p-3 sm:p-4 ${
                      changePreview < 0
                        ? "border-brand/50 bg-brand/10 text-brand-300"
                        : "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                    }`}
                  >
                    <p className="text-xs font-bold tracking-wider uppercase">
                      {changePreview < 0 ? "Falta por cobrar" : "Vuelto a entregar"}
                    </p>
                    <p className="mt-0.5 text-2xl font-black leading-tight sm:text-3xl">
                      {formatMoney(Math.abs(changePreview), "NIO")}
                    </p>
                    {changePreview < 0 ? (
                      <p className="mt-1 text-sm font-medium">
                        Este monto todavía no cubre el pase.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-fog">
                    Si cobrás en efectivo, ingresá el billete recibido para calcular y registrar el vuelto.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="walkin-fx"
                  className="block text-sm font-semibold text-ink"
                >
                  Tasa NIO / USD
                </label>
                <input
                  id="walkin-fx"
                  type="number"
                  inputMode="decimal"
                  step="0.0001"
                  min="0.0001"
                  value={fxText}
                  onChange={(e) => setFxText(e.target.value)}
                  disabled={busy}
                  required
                  className="min-h-11 w-full rounded-xl border border-line bg-paper px-3.5 text-sm text-ink focus:border-brand focus:outline-none"
                />
                <p className="text-xs text-fog">
                  Sugerida: C${DEFAULT_FX.toFixed(2)}.
                </p>
              </div>
            </div>

            {errorMessage ? (
              <p
                role="alert"
                className="rounded-xl border border-brand/45 bg-brand/10 px-4 py-3 text-sm text-brand-200"
              >
                {errorMessage}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy || nioMethods.length === 0 || nioAccounts.length === 0}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand px-6 text-base font-bold text-onbrand shadow-[0_0_24px_rgba(216,26,34,0.35)] transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Ticket className="size-5" aria-hidden="true" />
              {busy
                ? "Registrando cobro…"
                : `Confirmar ${dayPass.name} · ${formatMoney(dayPass.amount, "NIO")}`}
            </button>
          </form>
        ) : null}
      </div>

      <aside className="space-y-4">
        <div className="rounded-3xl border border-line bg-card p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Info className="size-4 text-brand-300" aria-hidden="true" />
            ¿Qué hace este cobro?
          </div>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-fog">
            <li>
              • Registra el ingreso directamente en tu{" "}
              <strong className="text-ink">turno de caja abierto</strong> y suma al arqueo final.
            </li>
            <li>
              • Emite un <strong className="text-ink">comprobante interno</strong>{" "}
              que puedes abrir o imprimir y se puede anular con motivo si hubo un error.
            </li>
            <li>
              • <strong className="text-ink">No crea ficha de cliente</strong>, no pide correo ni teléfono y no guarda historial de asistencias.
            </li>
          </ul>
        </div>

        <div className="rounded-3xl border border-line bg-card p-5">
          <p className="text-sm font-bold text-ink">¿Decidió inscribirse?</p>
          <p className="mt-1.5 text-xs leading-relaxed text-fog">
            Para semana, quincena, mes, Boxeo o si la persona quiere QR y registro de asistencias, creale primero su ficha.
          </p>
          <Link
            href={`${prefix}/clientes?intent=new-sale`}
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-4 text-xs font-semibold text-ink transition hover:border-brand hover:bg-brand/20"
          >
            <UserPlus className="size-4 text-brand-300" aria-hidden="true" />
            Ir a Crear cliente y cobrar
          </Link>
        </div>

        <div className="rounded-3xl border border-line bg-card p-5">
          <p className="text-sm font-bold text-ink">¿Solo compra agua o un producto?</p>
          <p className="mt-1.5 text-xs leading-relaxed text-fog">
            Los productos se cobran desde{" "}
            <Link
              href={`${prefix}/ventas/productos`}
              className="font-semibold text-brand-300 underline underline-offset-2"
            >
              Venta de productos
            </Link>{" "}
            eligiendo <strong className="text-ink">Venta particular</strong> para descontar inventario automáticamente.
          </p>
        </div>
      </aside>
    </div>
  );
}
