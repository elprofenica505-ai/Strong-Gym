import { getSupabaseServerClient } from "@/lib/supabase/server";
import { checkedRead, DataReadError, requireRows } from "@/lib/data/read-result";
import type { MeasureKey } from "@/lib/progress/rules";

export interface MeasurementRow {
  id: string;
  measuredOn: string;
  weightKg: number;
  heightCm: number | null;
  values: Record<MeasureKey, number | null>;
  notes: string | null;
}

export interface GoalRow {
  id: string;
  goalType: "perdida" | "ganancia" | "mantenimiento" | "otra";
  otherLabel: string | null;
  startsOn: string;
  targetDate: string;
  targetWeightKg: number | null;
}

export interface RoutineRow {
  id: string;
  name: string;
  days: string[];
  exercises: Array<{ ejercicio: string; series: number | null; reps: string | null; descanso_s: number | null }>;
  startsOn: string;
}

export interface ClientProgress {
  clientId: string;
  clientName: string;
  planName?: string | null;
  isMyPersonalized?: boolean;
  isAssigned?: boolean;
  personalRoutine: RoutineRow | null;
  /** Altura guardada en la ficha (única fuente; ver 00052). Null si aún no se registró. */
  fichaHeightCm: number | null;
  measurements: MeasurementRow[];
  goal: GoalRow | null;
  routine: RoutineRow | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Progreso de un cliente, leído con la sesión del usuario. Si RLS no devuelve
 * nada, la pantalla lo muestra como "sin acceso", nunca como cliente vacío.
 * Un error de consulta lanza DataReadError (no se confunde con "sin datos").
 */
export async function getClientProgress(clientId: string): Promise<ClientProgress | null> {
  return checkedRead("PROGRESS", async () => {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;

    // Nombre: caja/admin lo leen de la ficha; entrenador, vía `trainer_floor_client` (sin PII).
    let clientName: string | null = null;
    let fichaHeightCm: number | null = null;
    let planName: string | null = null;
    let isMyPersonalized = false;
    let isAssigned = false;
    const ficha = await supabase
      .from("gym_clients")
      .select("full_name, height_cm, plans(name_es)")
      .eq("id", clientId)
      .maybeSingle();
    if (!ficha.error && ficha.data) {
      clientName = ficha.data.full_name as string;
      fichaHeightCm = num(ficha.data.height_cm);
      const planRel = ficha.data.plans as { name_es?: string | null } | { name_es?: string | null }[] | null;
      planName = (Array.isArray(planRel) ? planRel[0]?.name_es : planRel?.name_es) ?? null;
    }
    if (!clientName) {
      const floor = await supabase.rpc("trainer_floor_client", { p_client: clientId });
      if (!floor.error) {
        const rows = (floor.data ?? []) as Array<{
          client_id: string;
          full_name: string | null;
          plan_name: string | null;
          height_cm: number | string | null;
          is_my_personalized: boolean;
          is_assigned: boolean;
        }>;
        const row = rows[0];
        if (row) {
          clientName = row.full_name ?? "Sin nombre";
          fichaHeightCm = num(row.height_cm);
          planName = row.plan_name ?? null;
          isMyPersonalized = row.is_my_personalized === true;
          isAssigned = row.is_assigned === true;
        }
      }
    }
    if (!clientName) return null;

    const [measures, goals, routines, personalRoutines] = await Promise.all([
      supabase.from("body_measurements").select("*").eq("client_id", clientId)
        .order("measured_on", { ascending: false }).order("created_at", { ascending: false }).limit(200),
      supabase.from("client_goals").select("*").eq("client_id", clientId).eq("status", "activa").limit(1),
      supabase.from("client_routines").select("*").eq("client_id", clientId).eq("status", "activa").eq("routine_type", "standard").limit(1),
      supabase.from("client_routines").select("*").eq("client_id", clientId).eq("status", "activa").eq("routine_type", "personalized").limit(1),
    ]);

    const measurements = requireRows("PROGRESS_MEASURES", measures).map((r: Record<string, unknown>): MeasurementRow => ({
      id: r.id as string,
      measuredOn: r.measured_on as string,
      weightKg: Number(r.weight_kg),
      heightCm: num(r.height_cm),
      values: {
        cintura_cm: num(r.cintura_cm), pecho_cm: num(r.pecho_cm),
        biceps_relajado_cm: num(r.biceps_relajado_cm), biceps_contraido_cm: num(r.biceps_contraido_cm),
        antebrazo_cm: num(r.antebrazo_cm), gluteo_cm: num(r.gluteo_cm),
        muslo_cm: num(r.muslo_cm), pantorrilla_cm: num(r.pantorrilla_cm),
      },
      notes: (r.notes as string | null) ?? null,
    }));

    const goalRow = requireRows("PROGRESS_GOAL", goals)[0] as Record<string, unknown> | undefined;
    const routineRow = requireRows("PROGRESS_ROUTINE", routines)[0] as Record<string, unknown> | undefined;
    const personalRoutineRow = requireRows("PROGRESS_PERSONAL_ROUTINE", personalRoutines)[0] as Record<string, unknown> | undefined;
    const toRoutine = (r?: Record<string, unknown>): RoutineRow | null => r ? {
      id: r.id as string, name: r.name as string, days: (r.days as string[]) ?? [],
      exercises: (r.exercises as RoutineRow["exercises"]) ?? [], startsOn: r.starts_on as string,
    } : null;

    return {
      clientId,
      clientName,
      planName,
      isMyPersonalized,
      isAssigned,
      personalRoutine: toRoutine(personalRoutineRow),
      fichaHeightCm,
      measurements,
      goal: goalRow ? {
        id: goalRow.id as string,
        goalType: goalRow.goal_type as GoalRow["goalType"],
        otherLabel: (goalRow.other_label as string | null) ?? null,
        startsOn: goalRow.starts_on as string,
        targetDate: goalRow.target_date as string,
        targetWeightKg: num(goalRow.target_weight_kg),
      } : null,
      routine: routineRow ? {
        id: routineRow.id as string,
        name: routineRow.name as string,
        days: (routineRow.days as string[]) ?? [],
        exercises: (routineRow.exercises as RoutineRow["exercises"]) ?? [],
        startsOn: routineRow.starts_on as string,
      } : null,
    };
  });
}

/** Socios activos visibles para el entrenador en piso (sin contacto ni montos). */
export async function getMyProgressRoster(): Promise<Array<{ clientId: string; fullName: string }>> {
  return checkedRead("PROGRESS_ROSTER", async () => {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("trainer_floor_roster");
    if (error) throw new DataReadError("PROGRESS_ROSTER", error.code);
    return ((data ?? []) as Array<{ client_id: string; full_name: string | null }>).map(r => ({
      clientId: r.client_id,
      fullName: r.full_name ?? "Sin nombre",
    }));
  });
}

/**
 * Progreso propio del cliente (función my_progress, migración 00040).
 * Sólo devuelve datos de la cuenta que inició sesión. Null = la cuenta no tiene ficha vinculada.
 */
export async function getMyProgress(): Promise<Omit<ClientProgress, "clientId"> | null> {
  return checkedRead("MY_PROGRESS", async () => {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const { data, error } = await supabase.rpc("my_progress");
    if (error) throw new DataReadError("MY_PROGRESS", error.code);
    if (!data) return null;
    const d = data as Record<string, unknown>;
    const measurements = ((d.measurements ?? []) as Array<Record<string, unknown>>).map((r): MeasurementRow => {
      const v = (r.values ?? {}) as Record<string, unknown>;
      return {
        id: `${r.measured_on as string}`,
        measuredOn: r.measured_on as string,
        weightKg: Number(r.weight_kg),
        heightCm: num(r.height_cm),
        values: {
          cintura_cm: num(v.cintura_cm), pecho_cm: num(v.pecho_cm),
          biceps_relajado_cm: num(v.biceps_relajado_cm), biceps_contraido_cm: num(v.biceps_contraido_cm),
          antebrazo_cm: num(v.antebrazo_cm), gluteo_cm: num(v.gluteo_cm),
          muslo_cm: num(v.muslo_cm), pantorrilla_cm: num(v.pantorrilla_cm),
        },
        notes: null,
      };
    });
    const g = d.goal as Record<string, unknown> | null;
    const goal: GoalRow | null = g ? {
      id: "meta",
      goalType: g.goal_type as GoalRow["goalType"],
      otherLabel: (g.other_label as string | null) ?? null,
      startsOn: g.starts_on as string,
      targetDate: g.target_date as string,
      targetWeightKg: num(g.target_weight_kg),
    } : null;
    const routineFrom = (r: Record<string, unknown> | null, id: string): RoutineRow | null => r ? {
      id, name: r.name as string, days: (r.days ?? []) as string[],
      exercises: (r.exercises ?? []) as RoutineRow["exercises"], startsOn: r.starts_on as string,
    } : null;
    const routine = routineFrom(d.routine as Record<string, unknown> | null, "rutina");
    const personalRoutine = routineFrom(d.personal_routine as Record<string, unknown> | null, "rutina-personalizada");
    // ficha_height_cm viene de la migración 00054; si la base aún no la tiene,
    // queda null y la vista usa la última medición como respaldo.
    return { clientName: (d.client_name as string) ?? "", personalRoutine, fichaHeightCm: num(d.ficha_height_cm), measurements, goal, routine };
  });
}
