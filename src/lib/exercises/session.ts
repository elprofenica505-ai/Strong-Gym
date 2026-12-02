import "server-only";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { DataReadError } from "@/lib/data/read-result";

/**
 * Sesión guiada del cliente (EX-09): registrar series de verdad y guardar el
 * resumen e historial.
 *
 * «Mi rutina» guarda el **plan**; esto guarda lo que **se hizo**: cada serie
 * con sus repeticiones y su peso, cuándo empezó y cuándo terminó la sesión.
 * Todo pasa por funciones de la base (`client_session_*`): el navegador nunca
 * manda un `client_id` —la sesión decide de quién es la sesión— ni toca las
 * tablas directo (están sin permisos).
 *
 * Las lecturas fallidas lanzan `DataReadError`; las escrituras devuelven
 * `{ ok: false, code }` con el código de la base, igual que la rutina.
 */

export type {
  LoggedSet,
  OpenWorkoutSession,
  SessionSummary,
  WorkoutSessionState,
} from "@/lib/exercises/session-flow";

import type {
  LoggedSet,
  OpenWorkoutSession,
  SessionSummary,
  WorkoutSessionState,
} from "@/lib/exercises/session-flow";

const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;
const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.map(record).filter((row): row is Record<string, unknown> => row !== null)
    : [];

function parseSet(value: unknown): LoggedSet | null {
  const row = record(value);
  if (!row) return null;
  const exerciseId = text(row.exerciseId);
  const setNumber = numberOrNull(row.setNumber);
  const reps = numberOrNull(row.reps);
  if (!exerciseId || setNumber === null || reps === null) return null;
  return {
    exerciseId,
    setNumber,
    reps,
    weightKg: numberOrNull(row.weightKg),
    loggedAt: text(row.loggedAt),
  };
}

function parseSummary(value: unknown): SessionSummary | null {
  const row = record(value);
  if (!row) return null;
  const sessionId = text(row.sessionId);
  if (!sessionId) return null;
  return {
    sessionId,
    startedAt: text(row.startedAt),
    finishedAt: typeof row.finishedAt === "string" ? row.finishedAt : null,
    durationSeconds: numberOrNull(row.durationSeconds) ?? 0,
    exercises: numberOrNull(row.exercises) ?? 0,
    sets: numberOrNull(row.sets) ?? 0,
    reps: numberOrNull(row.reps) ?? 0,
    volumeKg: numberOrNull(row.volumeKg) ?? 0,
    detail: rows(row.detail)
      .map((item) => ({
        exerciseId: text(item.exerciseId),
        nameEs: text(item.nameEs),
        sets: numberOrNull(item.sets) ?? 0,
        reps: numberOrNull(item.reps) ?? 0,
        volumeKg: numberOrNull(item.volumeKg) ?? 0,
      }))
      .filter((item) => item.exerciseId),
  };
}

/**
 * Estado de la sesión: la abierta (con sus series) y el historial.
 * Sin ficha de cliente no hay sesión: caso real, no error.
 */
export async function getWorkoutSessionState(): Promise<WorkoutSessionState> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) throw new DataReadError("SESSION_STATE", "DEMO");
  const { data, error } = await supabase.rpc("client_session_state");
  if (error && (error.message ?? "").toUpperCase().includes("NO_CLIENT"))
    return { open: null, history: [] };
  if (error) throw new DataReadError("SESSION_STATE", error.code);
  const value = record(data) ?? {};
  const openRow = record(value.open);
  const open: OpenWorkoutSession | null = openRow
    ? (() => {
        const id = text(openRow.id);
        if (!id) return null;
        return {
          id,
          startedAt: text(openRow.startedAt),
          sets: rows(openRow.sets).map(parseSet).filter((s): s is LoggedSet => s !== null),
        };
      })()
    : null;
  return {
    open,
    history: rows(value.history)
      .map(parseSummary)
      .filter((s): s is SessionSummary => s !== null),
  };
}

/** Arranca la sesión (o retoma la abierta). `resumed` = ya había una en curso. */
export async function startWorkoutSession(): Promise<
  { ok: true; session: OpenWorkoutSession; resumed: boolean } | { ok: false; code: string }
> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, code: "DEMO" };
  const { data, error } = await supabase.rpc("client_session_start");
  if (error) return { ok: false, code: (error.message ?? "UNKNOWN").toUpperCase() };
  const value = record(data) ?? {};
  const id = text(value.id);
  if (!id) return { ok: false, code: "UNKNOWN" };
  return {
    ok: true,
    session: {
      id,
      startedAt: text(value.startedAt),
      sets: rows(value.sets).map(parseSet).filter((s): s is LoggedSet => s !== null),
    },
    resumed: value.resumed === true,
  };
}

/** Registra una serie. Mandar la misma serie otra vez la corrige, no duplica. */
export async function logWorkoutSet(input: {
  sessionId: string;
  exerciseId: string;
  setNumber: number;
  reps: number;
  weightKg: number | null;
}): Promise<{ ok: true; set: LoggedSet } | { ok: false; code: string }> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, code: "DEMO" };
  const { data, error } = await supabase.rpc("client_session_log_set", {
    p_session: input.sessionId,
    p_exercise: input.exerciseId,
    p_set: input.setNumber,
    p_reps: input.reps,
    p_weight: input.weightKg,
  });
  if (error) return { ok: false, code: (error.message ?? "UNKNOWN").toUpperCase() };
  const set = parseSet(data);
  if (!set) return { ok: false, code: "UNKNOWN" };
  return { ok: true, set };
}

/** Quita una serie (para corregir un error). Idempotente. */
export async function unlogWorkoutSet(input: {
  sessionId: string;
  exerciseId: string;
  setNumber: number;
}): Promise<{ ok: true } | { ok: false; code: string }> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, code: "DEMO" };
  const { error } = await supabase.rpc("client_session_unlog_set", {
    p_session: input.sessionId,
    p_exercise: input.exerciseId,
    p_set: input.setNumber,
  });
  if (error) return { ok: false, code: (error.message ?? "UNKNOWN").toUpperCase() };
  return { ok: true };
}

/**
 * Termina la sesión y devuelve el resumen. Si no se registró ninguna serie la
 * sesión se descarta (`discarded`): no se guarda un historial vacío.
 */
export async function finishWorkoutSession(sessionId: string): Promise<
  { ok: true; summary: SessionSummary | null; discarded: boolean } | { ok: false; code: string }
> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, code: "DEMO" };
  const { data, error } = await supabase.rpc("client_session_finish", {
    p_session: sessionId,
  });
  if (error) return { ok: false, code: (error.message ?? "UNKNOWN").toUpperCase() };
  const value = record(data);
  if (value && value.discarded === true) return { ok: true, summary: null, discarded: true };
  const summary = parseSummary(data);
  if (!summary) return { ok: false, code: "UNKNOWN" };
  return { ok: true, summary, discarded: false };
}
