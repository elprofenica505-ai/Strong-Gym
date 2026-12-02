/**
 * Reglas puras de la sesión guiada: qué serie sigue, qué ejercicio falta y
 * cómo se muestra el resumen.
 *
 * Sin base, sin navegador y sin `server-only`: las mismas funciones las usa el
 * componente de cliente, el servidor y las pruebas, para que la pantalla no
 * decida nada que la base no haya decidido ya.
 */

export interface LoggedSet {
  exerciseId: string;
  setNumber: number;
  reps: number;
  weightKg: number | null;
  loggedAt: string;
}

export interface OpenWorkoutSession {
  id: string;
  startedAt: string;
  sets: LoggedSet[];
}

export interface SessionSummary {
  sessionId: string;
  startedAt: string;
  finishedAt: string | null;
  durationSeconds: number;
  exercises: number;
  sets: number;
  reps: number;
  volumeKg: number;
  detail: {
    exerciseId: string;
    nameEs: string;
    sets: number;
    reps: number;
    volumeKg: number;
  }[];
}

export interface WorkoutSessionState {
  /** Sesión abierta, si hay una en curso (para retomarla al recargar). */
  open: OpenWorkoutSession | null;
  /** Las últimas 20 terminadas, de la más reciente a la más vieja. */
  history: SessionSummary[];
}

/** Las series registradas de un ejercicio, en orden de número de serie. */
export function setsForExercise(
  sets: readonly LoggedSet[],
  exerciseId: string,
): LoggedSet[] {
  return sets
    .filter((set) => set.exerciseId === exerciseId)
    .sort((a, b) => a.setNumber - b.setNumber);
}

/**
 * El número de la próxima serie: el mayor registrado **más uno**.
 *
 * No es `cantidad + 1`: si se borró la serie 2 de cuatro (quedan 1, 3 y 4),
 * `cantidad + 1` daría 3 y pisaría la serie 3 viva. Con el máximo, la borrada
 * se rellena sólo si era la última.
 */
export function nextSetNumber(
  sets: readonly LoggedSet[],
  exerciseId: string,
): number {
  const numbers = setsForExercise(sets, exerciseId).map((set) => set.setNumber);
  return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
}

/**
 * Cuántas series faltan para dar el ejercicio por hecho.
 *
 * Con dosis guardada (`item.sets`) se compara contra ella; sin dosis —series
 * libres— basta con una serie registrada, porque nadie dijo cuántas había que
 * hacer.
 */
export function missingSets(
  item: { exerciseId: string; sets: number | null },
  sets: readonly LoggedSet[],
): number {
  const done = setsForExercise(sets, item.exerciseId).length;
  const target = item.sets ?? 1;
  return Math.max(0, target - done);
}

/** El primer ejercicio con series pendientes; si no falta ninguno, el último. */
export function resumeIndex(
  items: readonly { exerciseId: string; sets: number | null }[],
  sets: readonly LoggedSet[],
): number {
  const pending = items.findIndex((item) => missingSets(item, sets) > 0);
  if (pending >= 0) return pending;
  return Math.max(0, items.length - 1);
}

/**
 * La repeticiones por defecto del campo: el primer número de la dosis guardada
 * cuando la dosis es un número o un rango (`«12»`, `«8-10»`).
 *
 * Textos con unidad (`«30 s»`, `«10 min»`) no precargan nada: ahí el número no
 * son repeticiones y rellenarlo sería mentir.
 */
export function parseDefaultReps(reps: string | null): string {
  if (!reps) return "";
  const match = /^\s*(\d+)\s*(?:-\s*\d+\s*)?$/.exec(reps);
  return match ? match[1] : "";
}

/** Duración de la sesión en palabras: «45 min», «1 h 5 min». */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
}

/** Peso movido con el formato de Nicaragua (es-NI). */
export function formatVolume(volumeKg: number): string {
  return new Intl.NumberFormat("es-NI", { maximumFractionDigits: 1 }).format(
    Math.max(0, volumeKg),
  );
}

/** Fecha y hora de una sesión en el huso del gimnasio. */
export function formatSessionDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-NI", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Managua",
  }).format(date);
}
