"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Loader2, Play, Trash2, Trophy } from "lucide-react";
import type { RoutineItem } from "@/lib/exercises/queries";
import {
  formatDuration,
  formatSessionDate,
  formatVolume,
  missingSets,
  nextSetNumber,
  parseDefaultReps,
  resumeIndex,
  setsForExercise,
  type LoggedSet,
  type SessionSummary,
  type WorkoutSessionState,
} from "@/lib/exercises/session-flow";
import { estimateSessionMinutes, restLabel } from "@/lib/exercises/prescription";
import { equipmentTone } from "@/lib/exercises/terms";
import { ExerciseMotion } from "@/components/exercises/exercise-motion";
import { ExerciseTimer } from "@/components/exercises/exercise-timer";
import { cn } from "@/lib/utils";

/**
 * Sesión guiada del cliente (EX-09): la rutina convertida en entrenamiento.
 *
 * La biblioteca y «Mi rutina» guardan el **plan**; esta pantalla registra lo
 * que **se hizo**: cada serie con sus repeticiones y su peso, con el descanso
 * controlado por el mismo reloj de la ficha, y al terminar guarda el resumen y
 * el historial. No depende de un entrenador: sigue la lista que el socio armó
 * él mismo.
 *
 * Decisiones que explica el código:
 *  - La sesión vive en la base (`client_workout_*`): si se cierra la pantalla
 *    se retoma donde estaba, y dos dispositivos no pisan la misma sesión.
 *  - El navegador sólo manda el id de la sesión que él recibió; quién es el
 *    cliente lo decide la base, igual que en «Mi rutina».
 *  - Terminar sin series **descarta** la sesión (no se llena el historial de
 *    renglones vacíos); con series guardadas parciales, aunque falten
 *    ejercicios — se avisa antes con `confirm`.
 */

type View = "intro" | "active" | "summary";

export function SessionRunner({
  items,
  locale,
  initialState,
  canSave,
}: {
  items: RoutineItem[];
  locale: string;
  initialState: WorkoutSessionState;
  canSave: boolean;
}) {
  const [view, setView] = useState<View>(initialState.open ? "active" : "intro");
  const [sessionId, setSessionId] = useState(initialState.open?.id ?? null);
  const [sets, setSets] = useState<LoggedSet[]>(initialState.open?.sets ?? []);
  const [history, setHistory] = useState<SessionSummary[]>(initialState.history);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [index, setIndex] = useState(() =>
    initialState.open ? resumeIndex(items, initialState.open.sets) : 0,
  );
  const current = items[Math.min(index, Math.max(0, items.length - 1))] ?? null;
  const [reps, setReps] = useState(() => parseDefaultReps(current?.reps ?? null));
  const [weight, setWeight] = useState(() => lastWeight(initialState.open?.sets ?? [], current?.exerciseId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // true sólo cuando el cambio de key viene de registrar una serie: así el
  // reloj de descanso arranca solo tras la serie y no al cambiar de ejercicio.
  const [justLogged, setJustLogged] = useState(false);

  const logged = current ? setsForExercise(sets, current.exerciseId) : [];
  const pending = current ? missingSets(current, sets) : 0;
  const restSeconds = current?.restSeconds && current.restSeconds > 0 ? current.restSeconds : 60;

  async function post(body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch("/api/exercises/session", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      cache: "no-store",
      body: JSON.stringify(body),
    });
    const data: unknown = await response.json().catch(() => null);
    const record = data !== null && typeof data === "object" ? (data as Record<string, unknown>) : null;
    if (response.status === 429) {
      const seconds = typeof record?.retryAfterSeconds === "number" ? record.retryAfterSeconds : 60;
      throw new Error(`Esperá ${seconds} segundos antes de volver a intentar.`);
    }
    if (!response.ok || !record || record.ok !== true) {
      throw new Error(
        typeof record?.message === "string"
          ? record.message
          : "No pudimos guardar el cambio. Reintentá en un momento.",
      );
    }
    return record;
  }

  function goTo(next: number) {
    const target = Math.max(0, Math.min(next, items.length - 1));
    const item = items[target];
    setIndex(target);
    setReps(parseDefaultReps(item?.reps ?? null));
    setWeight(lastWeight(sets, item?.exerciseId));
    setJustLogged(false);
    setError(null);
  }

  async function start() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = await post({ action: "start" });
      const session = body.session as { id: string; sets: LoggedSet[] } | undefined;
      if (!session) throw new Error("No pudimos guardar el cambio. Reintentá en un momento.");
      setSessionId(session.id);
      setSets(session.sets);
      setIndex(resumeIndex(items, session.sets));
      setSummary(null);
      setView("active");
      if (body.resumed === true && session.sets.length > 0)
        setNotice("Retomaste la sesión que tenías en curso.");
      const item = items[resumeIndex(items, session.sets)];
      setReps(parseDefaultReps(item?.reps ?? null));
      setWeight(lastWeight(session.sets, item?.exerciseId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No pudimos empezar la sesión.");
    } finally {
      setBusy(false);
    }
  }

  async function logSet() {
    if (!current || !sessionId) return;
    const repsValue = Number(reps);
    if (!Number.isInteger(repsValue) || repsValue < 1 || repsValue > 999) {
      setError("Las repeticiones van de 1 a 999.");
      return;
    }
    const weightText = weight.trim().replace(",", ".");
    let weightValue: number | null = null;
    if (weightText !== "") {
      weightValue = Number(weightText);
      if (!Number.isFinite(weightValue) || weightValue < 0 || weightValue > 999.99) {
        setError("El peso va de 0 a 999,99 kg. Dejalo vacío si es con tu peso corporal.");
        return;
      }
    }
    const setNumber = nextSetNumber(sets, current.exerciseId);
    if (setNumber > 50) {
      setError("Ya registraste 50 series de este ejercicio.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = await post({
        action: "log",
        sessionId,
        exerciseId: current.exerciseId,
        setNumber,
        reps: repsValue,
        weightKg: weightValue,
      });
      const loggedSet = body.set as LoggedSet | undefined;
      if (!loggedSet) throw new Error("No pudimos guardar el cambio. Reintentá en un momento.");
      setSets((before) => [
        ...before.filter(
          (item) =>
            !(item.exerciseId === loggedSet.exerciseId && item.setNumber === loggedSet.setNumber),
        ),
        loggedSet,
      ]);
      setJustLogged(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No pudimos registrar la serie.");
    } finally {
      setBusy(false);
    }
  }

  async function unlog(setNumber: number) {
    if (!current || !sessionId) return;
    setBusy(true);
    setError(null);
    try {
      await post({ action: "unlog", sessionId, exerciseId: current.exerciseId, setNumber });
      setSets((before) =>
        before.filter(
          (item) => !(item.exerciseId === current.exerciseId && item.setNumber === setNumber),
        ),
      );
      setJustLogged(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No pudimos quitar la serie.");
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!sessionId) return;
    const left = items.filter((item) => missingSets(item, sets) > 0).length;
    let question: string | null = null;
    if (sets.length === 0)
      question = "No registraste ninguna serie: la sesión no se guarda. ¿Querés salir igual?";
    else if (left > 0)
      question = `Todavía ${left === 1 ? "falta 1 ejercicio" : `faltan ${left} ejercicios`} por registrar. ¿Terminar la sesión igual?`;
    if (question && !window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      const body = await post({ action: "finish", sessionId });
      if (body.discarded === true) {
        setSessionId(null);
        setSets([]);
        setView("intro");
        setNotice("La sesión se descartó: no registraste series.");
        return;
      }
      const done = body.summary as SessionSummary | undefined;
      if (!done) throw new Error("No pudimos guardar el cambio. Reintentá en un momento.");
      setSummary(done);
      setHistory((before) => [done, ...before.filter((item) => item.sessionId !== done.sessionId)]);
      setSessionId(null);
      setSets([]);
      setView("summary");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No pudimos terminar la sesión.");
    } finally {
      setBusy(false);
    }
  }

  if (!canSave) {
    return (
      <p className="rounded-xl border border-line bg-card p-3 text-sm text-fog">
        Para usar la sesión guiada necesitás ficha de cliente vinculada a tu cuenta.
        Pedile a recepción que la vincule.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-xl border border-alert/40 bg-card p-3 text-sm text-alert" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-xl border border-line bg-card p-3 text-sm text-fog">{notice}</p>
      ) : null}

      {view === "summary" && summary ? <SummaryCard summary={summary} locale={locale} /> : null}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-card p-6 text-center">
          <p className="text-sm text-fog">
            Todavía no guardaste ejercicios. Abrí la biblioteca, elegí uno y tocá
            «Guardar en mi rutina»: la sesión se arma acá con sus series y descansos.
          </p>
          <Link
            href={`/${locale}/mi-cuenta/ejercicios`}
            className="mt-3 inline-flex rounded-full bg-brand px-4 py-2 text-sm font-semibold text-onbrand"
          >
            Ir a la biblioteca
          </Link>
        </div>
      ) : null}

      {view === "intro" && items.length > 0 ? (
        <section className="space-y-3 rounded-2xl border border-line bg-card p-5">
          <h2 className="text-base font-bold text-ink">Tu rutina, serie por serie</h2>
          <ul className="space-y-1.5 text-sm leading-relaxed text-fog">
            <li>· Registrás cada serie con sus repeticiones y su peso, o con tu peso corporal.</li>
            <li>· El reloj de descanso arranca solo al terminar la serie, con el tiempo que guardaste.</li>
            <li>· Al terminar queda el resumen de la sesión y el historial de las anteriores.</li>
          </ul>
          <p className="text-sm font-semibold text-ink">
            {items.length} {items.length === 1 ? "ejercicio" : "ejercicios"} · ≈{" "}
            {estimateSessionMinutes(
              items.map((item) => ({
                sets: item.sets,
                restSeconds: item.restSeconds,
                reps: item.reps,
                category: null,
              })),
            )}{" "}
            min
          </p>
          <button
            type="button"
            onClick={start}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-onbrand transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            Empezar sesión
          </button>
        </section>
      ) : null}

      {view === "active" && current ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-card p-3">
            <p className="text-sm font-semibold text-ink">
              Ejercicio {index + 1} de {items.length}
            </p>
            <ol className="flex flex-wrap gap-1.5">
              {items.map((item, position) => {
                const done = missingSets(item, sets) === 0;
                const isCurrent = position === index;
                return (
                  <li key={item.exerciseId}>
                    <button
                      type="button"
                      onClick={() => goTo(position)}
                      aria-current={isCurrent ? "step" : undefined}
                      aria-label={`Ejercicio ${position + 1}: ${item.nameEs}, ${done ? "listo" : "pendiente"}`}
                      className={cn(
                        "flex size-8 items-center justify-center rounded-full text-xs font-bold transition-colors",
                        isCurrent
                          ? "bg-brand text-onbrand"
                          : done
                            ? "bg-brand-soft text-brand-300"
                            : "border border-line bg-paper text-fog hover:border-brand",
                      )}
                    >
                      {done && !isCurrent ? <Check className="size-4" aria-hidden="true" /> : position + 1}
                    </button>
                  </li>
                );
              })}
            </ol>
            <button
              type="button"
              onClick={finish}
              disabled={busy}
              className="ml-auto rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand disabled:opacity-60"
            >
              Terminar sesión
            </button>
          </div>

          <article className="space-y-3 rounded-2xl border border-line bg-card p-4">
            <ExerciseMotion
              name={current.nameEs}
              frames={current}
              tone={equipmentTone(current.equipment)}
              variant="card"
              className="aspect-[4/3] w-full"
            />
            <div className="space-y-1">
              <Link
                href={`/${locale}/mi-cuenta/ejercicios/${encodeURIComponent(current.exerciseId)}`}
                className="text-lg font-bold text-ink hover:text-brand"
              >
                {current.nameEs}
              </Link>
              <p className="text-sm font-semibold text-ink">
                {current.sets ? `${current.sets} series` : "Series libres"}
                {current.reps ? ` × ${current.reps}` : ""}
                {current.restSeconds !== null ? ` · descanso ${restLabel(current.restSeconds)}` : ""}
              </p>
              <p className="text-xs text-fog">
                <Link href={`/${locale}/mi-cuenta/ejercicios/${encodeURIComponent(current.exerciseId)}`} className="underline underline-offset-2 hover:text-brand">
                  Ver instrucciones y movimiento
                </Link>
              </p>
              {current.note ? <p className="text-xs text-fog">{current.note}</p> : null}
            </div>
          </article>

          <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">
                {pending > 0
                  ? `Series: ${logged.length} de ${current.sets ?? logged.length + pending}`
                  : `Series hechas: ${logged.length}`}
              </p>
              {pending === 0 && logged.length > 0 ? (
                <p className="inline-flex items-center gap-1 text-xs font-semibold text-brand-300">
                  <Check className="size-3.5" aria-hidden="true" />
                  Listo, pasá al siguiente
                </p>
              ) : null}
            </div>

            {logged.length > 0 ? (
              <ul className="space-y-1.5">
                {logged.map((set) => (
                  <li
                    key={set.setNumber}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                  >
                    <span className="text-ink">
                      Serie {set.setNumber} · {set.reps} reps
                      {set.weightKg !== null ? ` · ${formatVolume(set.weightKg)} kg` : " · peso corporal"}
                    </span>
                    <button
                      type="button"
                      onClick={() => unlog(set.setNumber)}
                      disabled={busy}
                      aria-label={`Quitar la serie ${set.setNumber} de ${current.nameEs}`}
                      className="rounded-full border border-line p-1.5 text-fog transition-colors hover:border-alert hover:text-alert disabled:opacity-60"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fog">Todavía no registraste series de este ejercicio.</p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-medium text-fog">
                Repeticiones
                <input
                  className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"
                  inputMode="numeric"
                  value={reps}
                  onChange={(event) => setReps(event.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                  placeholder="8"
                />
              </label>
              <label className="text-xs font-medium text-fog">
                Peso (kg)
                <input
                  className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"
                  inputMode="decimal"
                  value={weight}
                  onChange={(event) => setWeight(event.target.value.slice(0, 6))}
                  placeholder="vacío = tu peso"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={logSet}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-onbrand transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              Registrar serie {nextSetNumber(sets, current.exerciseId)}
            </button>

            <ExerciseTimer
              key={`${current.exerciseId}-${logged.length}-${justLogged ? "a" : "m"}`}
              seconds={restSeconds}
              autoStart={justLogged}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
              className="inline-flex items-center gap-1 rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand disabled:opacity-50"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Anterior
            </button>
            {index < items.length - 1 ? (
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                className="ml-auto inline-flex items-center gap-1 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-onbrand transition-opacity hover:opacity-90"
              >
                Siguiente
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                disabled={busy}
                className="ml-auto inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-onbrand transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trophy className="size-4" aria-hidden="true" />
                )}
                Terminar sesión
              </button>
            )}
          </div>
        </section>
      ) : null}

      <HistoryList history={history} />
    </div>
  );
}

/** El resumen de la sesión terminada: duración, totales y el detalle por ejercicio. */
function SummaryCard({ summary, locale }: { summary: SessionSummary; locale: string }) {
  return (
    <section className="space-y-3 rounded-2xl border border-brand/40 bg-brand-soft/40 p-5">
      <h2 className="inline-flex items-center gap-2 text-base font-bold text-ink">
        <Trophy className="size-5 text-brand-300" aria-hidden="true" />
        Sesión guardada
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Duración" value={formatDuration(summary.durationSeconds)} />
        <Stat label="Ejercicios" value={String(summary.exercises)} />
        <Stat label="Series" value={String(summary.sets)} />
        <Stat label="Peso movido" value={`${formatVolume(summary.volumeKg)} kg`} />
      </div>
      <ul className="space-y-1 text-sm text-ink">
        {summary.detail.map((row) => (
          <li key={row.exerciseId} className="flex flex-wrap justify-between gap-2">
            <span>{row.nameEs}</span>
            <span className="text-fog">
              {row.sets} series · {row.reps} reps · {formatVolume(row.volumeKg)} kg
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/${locale}/mi-cuenta/ejercicios/rutina`}
          className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand"
        >
          Volver a mi rutina
        </Link>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-card p-3">
      <p className="text-[0.6875rem] uppercase tracking-wide text-fog">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-ink">{value}</p>
    </div>
  );
}

/** Las sesiones terminadas, de la más reciente a la más vieja. */
function HistoryList({ history }: { history: SessionSummary[] }) {
  if (history.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-base font-bold text-ink">Historial</h2>
      <p className="text-xs text-fog">
        Las últimas {history.length} {history.length === 1 ? "sesión terminada" : "sesiones terminadas"}.
      </p>
      <ol className="space-y-2">
        {history.map((session) => (
          <li key={session.sessionId} className="rounded-2xl border border-line bg-card p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-ink">{formatSessionDate(session.startedAt)}</p>
              <p className="text-sm text-fog">{formatDuration(session.durationSeconds)}</p>
            </div>
            <p className="mt-1 text-xs text-fog">
              {session.exercises} {session.exercises === 1 ? "ejercicio" : "ejercicios"} ·{" "}
              {session.sets} series · {session.reps} repeticiones ·{" "}
              {formatVolume(session.volumeKg)} kg
            </p>
            {session.detail.length > 0 ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-brand-300">
                  Ver detalle
                </summary>
                <ul className="mt-1.5 space-y-0.5 text-xs text-fog">
                  {session.detail.map((row) => (
                    <li key={row.exerciseId}>
                      {row.nameEs} — {row.sets} series × {row.reps} reps
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** El peso de la última serie del mismo ejercicio, para no reescribirlo cada vez. */
function lastWeight(sets: readonly LoggedSet[], exerciseId: string | undefined): string {
  if (!exerciseId) return "";
  const done = setsForExercise(sets, exerciseId);
  const last = done[done.length - 1];
  return last && last.weightKg !== null ? String(last.weightKg) : "";
}
