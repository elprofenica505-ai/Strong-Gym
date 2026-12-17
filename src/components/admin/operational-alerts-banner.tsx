"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Volume2,
} from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { playAlert, setSoundMuted, soundMuted, unlockAudio } from "@/lib/sound";
import {
  alertKindLabel,
  CAJA_ALERT_REPEAT_MS,
  formatElapsedWait,
  formatNioAlert,
  type OperationalAlertItem,
} from "@/lib/alerts/types";

const POLL_INTERVAL_MS = 20_000;
const BLINK_INTERVAL_MS = 1_200;
const CLOCK_TICK_MS = 30_000;

/**
 * Banner rojo persistente en todo el panel (solo Caja y Administración con 2FA;
 * nunca para entrenadores ni socios).
 *
 * - Muestra alertas online pendientes (pedidos, comprobantes, prospectos,
 *   mensajes de contacto, chat ARM y reservas).
 * - Sobrevive recargas de página (respaldado por `public.operational_alerts`).
 * - Reproduce sonido de aviso al aparecer y repite cada 60 s mientras exista
 *   al menos una alerta sin marcar como «Revisado».
 * - Parpadea el título de la pestaña del navegador hasta que se marque
 *   «Revisado».
 * - Nunca muestra alertas de control del dueño ni conteos de escalación.
 */
export function OperationalAlertsBanner({ enabled }: { enabled: boolean }) {
  const { locale } = useDictionary();
  const pathname = usePathname() ?? "";
  const channelName = `op-alerts:${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  const [alerts, setAlerts] = useState<OperationalAlertItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [muted, setMuted] = useState(false);
  const [pendingSetup, setPendingSetup] = useState(false);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const baseTitleRef = useRef<string>("");
  const isBlinkingRef = useRef(false);
  const pendingSetupRef = useRef(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isEn = locale === "en";

  const triggerSound = useCallback(() => {
    const isMutedNow = soundMuted();
    setMuted(isMutedNow);
    if (!isMutedNow) {
      playAlert();
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled || pendingSetupRef.current) return;
    try {
      const res = await fetch("/api/panel/alerts", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        alerts?: OperationalAlertItem[];
        pendingSetup?: boolean;
      };
      if (body.pendingSetup) {
        pendingSetupRef.current = true;
        setPendingSetup(true);
        setAlerts([]);
        return;
      }
      const next = Array.isArray(body.alerts) ? body.alerts : [];
      const nextIds = new Set(next.map((item) => item.id));
      const hasNew = next.some((item) => !knownIdsRef.current.has(item.id));
      knownIdsRef.current = nextIds;
      setAlerts(next);
      setNowMs(Date.now());

      if (!initializedRef.current) {
        initializedRef.current = true;
        // Si ya había alertas pendientes al abrir o recargar, sonar enseguida.
        if (next.length > 0) {
          triggerSound();
        }
      } else if (hasNew) {
        triggerSound();
      }
    } catch {
      /* sin conexión momentánea; el siguiente polling reintenta */
    }
  }, [enabled, triggerSound]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      void refresh();
    }, 250);
  }, [refresh]);

  // Desbloquea Web Audio en el primer gesto del usuario dentro del panel.
  useEffect(() => {
    if (!enabled) return;
    const syncId = window.setTimeout(() => setMuted(soundMuted()), 0);
    const onGesture = () => {
      unlockAudio();
      setMuted(soundMuted());
    };
    window.addEventListener("pointerdown", onGesture, { passive: true });
    window.addEventListener("keydown", onGesture, { passive: true });
    return () => {
      window.clearTimeout(syncId);
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [enabled]);

  // Carga inicial, polling de respaldo, foco de ventana y Realtime.
  useEffect(() => {
    if (!enabled || pendingSetup) return;
    let cancelled = false;
    const initialId = window.setTimeout(() => {
      if (!cancelled) void refresh();
    }, 0);

    const pollId = window.setInterval(() => {
      if (!cancelled) void refresh();
    }, POLL_INTERVAL_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        void refresh();
      }
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    type BrowserClient = NonNullable<ReturnType<typeof getSupabaseBrowserClient>>;
    let supabase: BrowserClient | null = null;
    let channel: ReturnType<BrowserClient["channel"]> | null = null;
    try {
      supabase = getSupabaseBrowserClient();
      if (supabase) {
        channel = supabase
          .channel(channelName)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "operational_alerts" },
            () => {
              if (!cancelled) scheduleRefresh();
            },
          )
          .subscribe();
      }
    } catch {
      /* el polling cubre si Realtime no está disponible */
    }

    return () => {
      cancelled = true;
      window.clearTimeout(initialId);
      window.clearInterval(pollId);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [enabled, pendingSetup, channelName, refresh, scheduleRefresh]);

  const count = alerts.length;

  // Repetición sonora cada 60 segundos mientras siga habiendo pendientes.
  useEffect(() => {
    if (!enabled || count === 0) return;
    const repeatId = window.setInterval(() => {
      triggerSound();
    }, CAJA_ALERT_REPEAT_MS);
    const clockId = window.setInterval(() => {
      setNowMs(Date.now());
    }, CLOCK_TICK_MS);
    return () => {
      window.clearInterval(repeatId);
      window.clearInterval(clockId);
    };
  }, [enabled, count, triggerSound]);

  // Captura el título real cuando el usuario cambia de ruta.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!isBlinkingRef.current && !document.title.startsWith("🔴 ")) {
      baseTitleRef.current = document.title;
    }
  }, [pathname]);

  // Parpadeo del título de la pestaña mientras existan alertas pendientes.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!enabled || count === 0) {
      if (isBlinkingRef.current && baseTitleRef.current) {
        document.title = baseTitleRef.current;
      }
      isBlinkingRef.current = false;
      return;
    }

    if (!isBlinkingRef.current && !document.title.startsWith("🔴 ")) {
      baseTitleRef.current = document.title || "Strong Fitness Gym";
    }
    isBlinkingRef.current = true;
    const alertTitle = isEn
      ? `🔴 (${count}) Review alert! · Strong Gym`
      : `🔴 (${count}) ¡Revisar alerta! · Strong Gym`;
    let showAlert = true;
    document.title = alertTitle;

    const blinkId = window.setInterval(() => {
      showAlert = !showAlert;
      document.title = showAlert
        ? alertTitle
        : baseTitleRef.current || "Strong Fitness Gym";
    }, BLINK_INTERVAL_MS);

    return () => {
      window.clearInterval(blinkId);
      if (baseTitleRef.current) {
        document.title = baseTitleRef.current;
      }
      isBlinkingRef.current = false;
    };
  }, [enabled, count, isEn]);

  const markReviewed = async (id: string) => {
    setReviewingId(id);
    setReviewError(null);
    try {
      const res = await fetch("/api/panel/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        setReviewError(
          isEn
            ? "Could not save review. Check connection and try again."
            : "No se pudo guardar «Revisado». Revisá la conexión e intentá de nuevo.",
        );
        return;
      }
      knownIdsRef.current.delete(id);
      setAlerts((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setReviewError(
        isEn
          ? "Connection error. The alert stays active until confirmed."
          : "Sin conexión. La alerta sigue activa hasta guardarse.",
      );
    } finally {
      setReviewingId(null);
    }
  };

  const handleUnmute = () => {
    setSoundMuted(false);
    setMuted(false);
    unlockAudio();
    playAlert();
  };

  if (!enabled || count === 0) return null;

  const first = alerts[0]!;
  const extraCount = count - 1;
  const visibleItems = expanded ? alerts : [first];

  return (
    <section
      role="alert"
      aria-live="assertive"
      className="sticky top-0 z-40 border-b-2 border-white/25 bg-brand text-white shadow-lg print:hidden"
    >
      <div className="container-x py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider">
            <BellRing className="size-4 shrink-0 animate-bounce" aria-hidden="true" />
            <span>
              {isEn
                ? `${count} pending online ${count === 1 ? "alert" : "alerts"}`
                : `${count} ${count === 1 ? "alerta online pendiente" : "alertas online pendientes"}`}
            </span>
            <span className="hidden rounded-full bg-black/25 px-2 py-0.5 text-[0.6875rem] font-semibold normal-case tracking-normal sm:inline">
              {isEn ? "Repeats every 60s until reviewed" : "Suena cada 60 s hasta marcar Revisado"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {muted ? (
              <button
                type="button"
                onClick={handleUnmute}
                className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-1 text-xs font-bold text-white transition-colors hover:bg-black/50"
              >
                <Volume2 className="size-3.5" aria-hidden="true" />
                {isEn ? "Enable sound" : "Activar sonido"}
              </button>
            ) : null}
            {extraCount > 0 ? (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-full border border-white/40 bg-white/10 px-2.5 py-1 text-xs font-bold text-white transition-colors hover:bg-white/20"
              >
                {expanded ? (
                  <>
                    {isEn ? "Hide extra" : "Ver menos"}
                    <ChevronUp className="size-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    {isEn ? `Show all (${count})` : `Ver todas (${count})`}
                    <ChevronDown className="size-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            ) : null}
          </div>
        </div>

        <ul className="mt-2 space-y-1.5">
          {visibleItems.map((item) => {
            const busy = reviewingId === item.id;
            const elapsed = formatElapsedWait(item.createdAt, nowMs, isEn ? "en" : "es");
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="rounded bg-white px-1.5 py-0.5 text-[0.6875rem] font-extrabold uppercase tracking-wide text-brand">
                      {alertKindLabel(item.kind, isEn ? "en" : "es")}
                    </span>
                    <span className="font-bold text-white">{item.title}</span>
                    {item.amountNio !== null ? (
                      <span className="rounded bg-white/15 px-1.5 py-0.5 text-xs font-extrabold text-white">
                        {formatNioAlert(item.amountNio)}
                      </span>
                    ) : null}
                    {elapsed ? (
                      <span className="inline-flex items-center gap-1 text-xs text-white/85">
                        <Clock className="size-3" aria-hidden="true" />
                        {elapsed}
                      </span>
                    ) : null}
                  </div>
                  {item.actorLabel || item.summary || item.contactHint ? (
                    <p className="mt-0.5 truncate text-xs text-white/90">
                      {[item.actorLabel, item.contactHint, item.summary]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Link
                    href={`/${locale}${item.targetPath}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/45 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
                  >
                    {isEn ? "Open" : "Atender"}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void markReviewed(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-brand shadow-sm transition-opacity hover:bg-white/90 disabled:opacity-60"
                  >
                    <Check className="size-3.5" aria-hidden="true" />
                    {busy
                      ? isEn
                        ? "Saving…"
                        : "Guardando…"
                      : isEn
                        ? "Reviewed"
                        : "Revisado"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {reviewError ? (
          <p className="mt-1.5 rounded-lg bg-black/40 px-2.5 py-1 text-xs font-semibold text-white">
            {reviewError}
          </p>
        ) : null}
      </div>
    </section>
  );
}
