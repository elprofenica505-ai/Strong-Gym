"use client";

import { useState, type ReactNode } from "react";
import { Check, CircleHelp, Clock3, Dumbbell, Loader2, Play, Trophy } from "lucide-react";
import Link from "next/link";
import type { MemberWorkoutHistory, MemberWorkoutSession, WorkoutExerciseLog } from "@/lib/exercises/queries";
import type { RoutineGroup } from "@/lib/progress/routine-view";

type RoutineConfig = {
  name: string;
  type: "standard" | "personalized" | "personal";
  days: string[];
  startsOn: string | null;
  groups: RoutineGroup[];
};

type DraftSet = { reps: string; weightKg: string; completed: boolean };
type Draft = { routine: RoutineConfig; startedAt: number; sets: DraftSet[][] };

const displayDate = (value: string, locale: string) => {
  const date = new Date(value);
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-NI", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Managua",
  }).format(date);
};

const prescribedReps = (value: string | null) => value?.match(/\d+/)?.[0] ?? "10";

export function MemberTrainingCenter({
  locale,
  routines,
  history: initialHistory,
  historyError,
  canLog,
}: {
  locale: string;
  routines: RoutineConfig[];
  history: MemberWorkoutHistory | null;
  historyError: string | null;
  canLog: boolean;
}) {
  const es = locale !== "en";
  const [history, setHistory] = useState(initialHistory);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function start(routine: RoutineConfig, startedAt: number, selectedGroups = routine.groups) {
    const activeRoutine = {
      ...routine,
      name: selectedGroups.length === 1 ? `${routine.name} · ${selectedGroups[0].day}` : routine.name,
      groups: selectedGroups,
    };
    const sets = activeRoutine.groups.flatMap((group) => group.items).map((item) =>
      Array.from({ length: Math.max(1, Math.min(item.series ?? 3, 20)) }, () => ({
        reps: prescribedReps(item.reps), weightKg: "", completed: false,
      })),
    );
    if (!sets.length) return;
    setDraft({ routine: activeRoutine, startedAt, sets });
    setDuration("");
    setNotes("");
    setError(null);
    setNotice(null);
  }

  function updateSet(exerciseIndex: number, setIndex: number, patch: Partial<DraftSet>) {
    setDraft((current) => current ? {
      ...current,
      sets: current.sets.map((exerciseSets, i) => i !== exerciseIndex ? exerciseSets :
        exerciseSets.map((set, j) => j === setIndex ? { ...set, ...patch } : set)),
    } : current);
  }

  async function finishWorkout() {
    if (!draft) return;
    const flatItems = draft.routine.groups.flatMap((group) => group.items);
    const exercises: WorkoutExerciseLog[] = flatItems.map((item, index) => ({
      name: item.name,
      sets: draft.sets[index].map((set) => ({
        reps: Math.max(0, Number.parseInt(set.reps, 10) || 0),
        weightKg: set.weightKg.trim() === "" ? null : Number(set.weightKg),
        completed: set.completed,
      })),
    }));
    if (!exercises.some((exercise) => exercise.sets.some((set) => set.completed))) {
      setError(es ? "Marcá al menos una serie realizada antes de guardar." : "Mark at least one completed set before saving.");
      return;
    }
    const elapsed = Math.max(1, Math.ceil((performance.now() - draft.startedAt) / 60000));
    const durationMinutes = duration.trim() ? Number(duration) : elapsed;
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 360) {
      setError(es ? "La duración debe ser de 1 a 360 minutos." : "Duration must be between 1 and 360 minutes.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/exercises/workout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          routineName: draft.routine.name,
          routineType: draft.routine.type,
          durationMinutes,
          notes: notes.trim() || null,
          exercises,
        }),
      });
      const body = await response.json().catch(() => null) as { ok?: boolean; id?: string; message?: string } | null;
      if (!response.ok || body?.ok !== true) {
        setError(body?.message ?? (es ? "No pudimos guardar el entrenamiento. Revisá la conexión e intentá otra vez." : "Could not save the workout. Check your connection and try again."));
        return;
      }
      const session: MemberWorkoutSession = {
        id: body.id ?? crypto.randomUUID(),
        routineName: draft.routine.name,
        routineType: draft.routine.type,
        performedAt: new Date().toISOString(),
        durationMinutes,
        notes: notes.trim() || null,
        exercises,
      };
      setHistory((current) => current ? {
        ...current,
        sessions: [session, ...current.sessions].slice(0, 20),
        totalSessions: current.totalSessions + 1,
        sessionsLast7Days: current.sessionsLast7Days + 1,
      } : { sessions: [session], totalSessions: 1, sessionsLast7Days: 1 });
      setDraft(null);
      setNotice(es ? "¡Entrenamiento guardado! Ya aparece en tu historial." : "Workout saved! It is now in your history.");
    } catch {
      setError(es ? "No pudimos guardar el entrenamiento. Revisá la conexión e intentá otra vez." : "Could not save the workout. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const plannedItems = draft?.routine.groups.flatMap((group) => group.items) ?? [];
  const completedSets = draft?.sets.reduce((sum, sets) => sum + sets.filter((set) => set.completed).length, 0) ?? 0;

  return (
    <div className="space-y-8">
      {canLog ? (
        <section className="grid gap-3 sm:grid-cols-3" aria-label={es ? "Resumen de entrenamiento" : "Training summary"}>
          <SummaryCard icon={<Dumbbell className="size-5" />} label={es ? "Entrenamientos guardados" : "Workouts logged"} value={history ? String(history.totalSessions) : historyError ? "—" : "0"} />
          <SummaryCard icon={<Trophy className="size-5" />} label={es ? "Últimos 7 días" : "Last 7 days"} value={history ? String(history.sessionsLast7Days) : historyError ? "—" : "0"} />
          <SummaryCard icon={<Clock3 className="size-5" />} label={es ? "Última sesión" : "Last workout"} value={history?.sessions[0] ? displayDate(history.sessions[0].performedAt, locale) : historyError ? "—" : (es ? "Todavía ninguna" : "None yet")} small />
        </section>
      ) : null}

      {notice ? <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm font-semibold text-emerald-300">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-xl border border-alert/40 bg-card p-4 text-sm text-alert">{error}</p> : null}

      {draft ? (
        <section className="space-y-5 rounded-3xl border border-brand/40 bg-card p-4 sm:p-6" aria-labelledby="active-workout-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-[0.16em] text-brand-300 uppercase">{es ? "ENTRENAMIENTO EN CURSO" : "WORKOUT IN PROGRESS"}</p>
              <h2 id="active-workout-title" className="mt-1 text-2xl font-black text-ink">{draft.routine.name}</h2>
              <p className="mt-1 text-sm text-mist">{completedSets} {es ? "series marcadas como realizadas" : "sets marked complete"}</p>
            </div>
            <button type="button" onClick={() => setDraft(null)} disabled={busy} className="min-h-10 rounded-full border border-line px-4 text-sm font-semibold text-mist hover:border-brand disabled:opacity-50">
              {es ? "Salir sin guardar" : "Exit without saving"}
            </button>
          </div>

          <div className="space-y-4">
            {draft.routine.groups.map((group, groupIndex) => {
              let offset = draft.routine.groups.slice(0, groupIndex).reduce((sum, item) => sum + item.items.length, 0);
              return (
                <div key={`${group.day}-${groupIndex}`} className="rounded-2xl border border-line p-3 sm:p-4">
                  <h3 className="font-bold text-ink">{group.day}{group.focus ? ` · ${group.focus}` : ""}</h3>
                  <div className="mt-3 space-y-3">
                    {group.items.map((item, localIndex) => {
                      const exerciseIndex = offset + localIndex;
                      return (
                        <article key={`${exerciseIndex}-${item.name}`} className="rounded-xl bg-paper p-3 sm:p-4">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="font-semibold text-ink">{item.name}</h4>
                            <span className="text-xs text-fog">{item.restSec ? `${item.restSec} s ${es ? "descanso" : "rest"}` : ""}</span>
                          </div>
                          <div className="mt-3 space-y-2">
                            {draft.sets[exerciseIndex].map((set, setIndex) => (
                              <div key={setIndex} className="grid grid-cols-[auto_minmax(4rem,1fr)_minmax(5rem,1fr)_auto] items-center gap-2">
                                <span className="min-w-11 text-xs font-semibold text-fog">{es ? "Serie" : "Set"} {setIndex + 1}</span>
                                <label className="text-xs text-fog">
                                  <span className="sr-only">{es ? "Repeticiones" : "Reps"} {setIndex + 1} · {item.name}</span>
                                  <input type="number" min="0" max="1000" step="1" inputMode="numeric" value={set.reps} onChange={(event) => updateSet(exerciseIndex, setIndex, { reps: event.target.value })} placeholder="reps" className="min-h-10 w-full rounded-lg border border-line bg-card px-2 text-sm text-ink" />
                                </label>
                                <label className="text-xs text-fog">
                                  <span className="sr-only">{es ? "Peso en kg" : "Weight in kg"} {setIndex + 1} · {item.name}</span>
                                  <input type="number" min="0" max="1000" step="0.25" inputMode="decimal" value={set.weightKg} onChange={(event) => updateSet(exerciseIndex, setIndex, { weightKg: event.target.value })} placeholder={es ? "kg" : "kg"} className="min-h-10 w-full rounded-lg border border-line bg-card px-2 text-sm text-ink" />
                                </label>
                                <label className="flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-xs font-semibold text-mist">
                                  <input type="checkbox" checked={set.completed} onChange={(event) => updateSet(exerciseIndex, setIndex, { completed: event.target.checked })} className="size-4 accent-brand" />
                                  <span className="sr-only">{es ? "Marcar serie realizada" : "Mark set complete"}</span>
                                  <Check className={`size-4 ${set.completed ? "text-emerald-400" : "text-fog"}`} aria-hidden="true" />
                                </label>
                              </div>
                            ))}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <label className="text-sm font-semibold text-ink">{es ? "Duración (minutos)" : "Duration (minutes)"}
              <input type="number" min="1" max="360" value={duration} onChange={(event) => setDuration(event.target.value)} placeholder={es ? "Automática" : "Automatic"} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-sm text-ink" />
              <span className="mt-1 block text-xs font-normal text-fog">{es ? "Si la dejás vacía, calculamos el tiempo desde que empezaste." : "Leave blank to calculate time from when you started."}</span>
            </label>
            <label className="text-sm font-semibold text-ink">{es ? "Nota opcional" : "Optional note"}
              <input type="text" maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={es ? "¿Cómo te sentiste? ¿Algo que quieras recordar?" : "How did it feel? Anything to remember?"} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-sm text-ink" />
            </label>
          </div>
          <button type="button" onClick={() => void finishWorkout()} disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-onbrand hover:bg-brand-600 disabled:opacity-60 sm:w-auto">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
            {busy ? (es ? "Guardando…" : "Saving…") : (es ? "Guardar entrenamiento" : "Save workout")}
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {routines.length ? routines.map((routine, index) => (
            <section key={`${routine.type}-${routine.name}-${index}`} className="rounded-3xl border border-line bg-card p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-[0.15em] text-brand-300 uppercase">
                    {routine.type === "personalized" ? (es ? "RUTINA PERSONALIZADA · TU ENTRENADOR" : "PERSONAL ROUTINE · YOUR TRAINER") : routine.type === "standard" ? (es ? "RUTINA ASIGNADA" : "ASSIGNED ROUTINE") : (es ? "TU LISTA PERSONAL" : "YOUR PERSONAL LIST")}
                  </p>
                  <h2 className="mt-1 text-2xl font-black text-ink">{routine.name}</h2>
                  {routine.startsOn ? <p className="mt-1 text-sm text-fog">{es ? "Activa desde" : "Active since"} {routine.startsOn}</p> : null}
                </div>
                {canLog && routine.groups.length ? (
                  <button type="button" onClick={(event) => start(routine, event.timeStamp)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-4 text-sm font-bold text-onbrand hover:bg-brand-600">
                    <Play className="size-4" aria-hidden="true" />{es ? "Empezar entrenamiento" : "Start workout"}
                  </button>
                ) : null}
              </div>
              {routine.days.length ? <p className="mt-3 text-sm text-mist">{es ? "Días programados:" : "Scheduled days:"} <strong className="text-ink">{routine.days.join(" · ")}</strong></p> : null}
              <div className="mt-5 grid gap-3 lg:grid-cols-2">
                {routine.groups.map((group, groupIndex) => (
                  <article key={`${group.day}-${groupIndex}`} className="rounded-2xl border border-line bg-paper p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-ink">{group.day}{group.focus ? <span className="font-normal text-mist"> · {group.focus}</span> : null}</h3>
                      {canLog ? (
                        <button type="button" onClick={(event) => start(routine, event.timeStamp, [group])} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-brand/50 px-3 text-xs font-bold text-brand-300 hover:bg-brand/10">
                          <Play className="size-3.5" aria-hidden="true" />{es ? "Entrenar este día" : "Train this day"}
                        </button>
                      ) : null}
                    </div>
                    <ol className="mt-3 space-y-2">
                      {group.items.map((item, itemIndex) => (
                        <li key={`${item.name}-${itemIndex}`} className="flex items-start justify-between gap-3 border-t border-line/70 pt-2 text-sm">
                          <span className="font-medium text-ink">{item.name}</span>
                          <span className="shrink-0 text-right text-xs text-mist">{item.series ?? "—"} {es ? "series" : "sets"}{item.reps ? ` · ${item.reps}` : ""}{item.restSec ? ` · ${item.restSec}s` : ""}</span>
                        </li>
                      ))}
                    </ol>
                  </article>
                ))}
              </div>
            </section>
          )) : (
            <section className="rounded-3xl border border-dashed border-line bg-card p-6 text-center">
              <Dumbbell className="mx-auto size-8 text-brand-300" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-bold text-ink">{es ? "Aún no hay una rutina para mostrar" : "No routine to show yet"}</h2>
              <p className="mx-auto mt-1 max-w-xl text-sm text-mist">{es ? "Cuando tu entrenador o recepción te asignen una, aparecerá aquí por días. Mientras tanto, podés armar una lista con ejercicios de la biblioteca." : "When your trainer or the front desk assigns one, it will appear here by day. Meanwhile, you can build a list from the exercise library."}</p>
              <Link href={`/${locale}/mi-cuenta/ejercicios`} className="mt-4 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-sm font-bold text-onbrand">{es ? "Abrir biblioteca" : "Open library"}</Link>
            </section>
          )}
        </div>
      )}

      {historyError ? (
        <div className="rounded-2xl border border-alert/40 bg-card p-4 text-sm text-mist">
          <p className="font-semibold text-alert">{es ? "No pudimos cargar el historial" : "Could not load workout history"}</p>
          <p className="mt-1">{es ? "No significa que esté vacío. Intentá de nuevo más tarde." : "This does not mean it is empty. Please try again later."}</p>
          <p className="mt-1 text-xs text-fog">{es ? "Código:" : "Code:"} {historyError}</p>
        </div>
      ) : history?.sessions.length ? (
        <section className="space-y-3" aria-labelledby="workout-history-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold tracking-[0.15em] text-brand-300 uppercase">{es ? "TU CONSTANCIA" : "YOUR CONSISTENCY"}</p>
              <h2 id="workout-history-title" className="text-2xl font-black text-ink">{es ? "Historial de entrenamientos" : "Workout history"}</h2>
            </div>
            <span className="text-sm text-mist">{history.totalSessions} {es ? "sesiones guardadas" : "sessions saved"}</span>
          </div>
          <ol className="space-y-2">
            {history.sessions.map((session) => (
              <li key={session.id} className="rounded-2xl border border-line bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="font-bold text-ink">{session.routineName}</h3>
                  <time className="text-xs text-fog" dateTime={session.performedAt}>{displayDate(session.performedAt, locale)}</time>
                </div>
                <p className="mt-1 text-sm text-mist">{session.durationMinutes ? `${session.durationMinutes} ${es ? "min" : "min"} · ` : ""}{session.exercises.length} {es ? "ejercicios" : "exercises"} · {session.exercises.reduce((sum, exercise) => sum + exercise.sets.filter((set) => set.completed).length, 0)} {es ? "series realizadas" : "sets completed"}</p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-semibold text-brand-300">{es ? "Ver resultados" : "View results"}</summary>
                  <ul className="mt-2 grid gap-1 text-sm text-mist sm:grid-cols-2">
                    {session.exercises.map((exercise, index) => {
                      const completed = exercise.sets.filter((set) => set.completed);
                      return <li key={`${session.id}-${index}`}><span className="font-medium text-ink">{exercise.name}</span>: {completed.length ? completed.map((set) => `${set.reps}${set.weightKg !== null ? ` × ${set.weightKg} kg` : ""}`).join(" · ") : (es ? "sin series completadas" : "no completed sets")}</li>;
                    })}
                  </ul>
                  {session.notes ? <p className="mt-2 text-sm text-mist">{session.notes}</p> : null}
                </details>
              </li>
            ))}
          </ol>
        </section>
      ) : canLog ? (
        <section className="rounded-2xl border border-line bg-card p-5 text-sm text-mist">
          <p className="font-semibold text-ink">{es ? "Tu historial empieza con tu primer entrenamiento" : "Your history starts with your first workout"}</p>
          <p className="mt-1">{es ? "Guardá la sesión cuando terminés y después vas a poder comparar tus repeticiones, pesos y constancia." : "Save your session when you finish and then you can compare reps, weights and consistency."}</p>
        </section>
      ) : null}

      {!canLog ? <p className="flex items-center gap-2 text-xs text-fog"><CircleHelp className="size-4" aria-hidden="true" />{es ? "El registro de sesiones está habilitado para socios adultos con ficha activa." : "Workout logging is available to adult members with an active profile."}</p> : null}
      {draft && !plannedItems.length ? <p className="sr-only">{es ? "No hay ejercicios para registrar." : "No exercises to log."}</p> : null}
    </div>
  );
}

function SummaryCard({ icon, label, value, small = false }: { icon: ReactNode; label: string; value: string; small?: boolean }) {
  return (
    <div className="flex min-h-24 items-start gap-3 rounded-2xl border border-line bg-card p-4">
      <span className="mt-0.5 text-brand-300">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-fog">{label}</p>
        <p className={`mt-1 font-black text-ink ${small ? "text-sm" : "text-2xl"}`}>{value}</p>
      </div>
    </div>
  );
}
