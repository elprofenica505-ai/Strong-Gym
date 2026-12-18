/**
 * Lecturas de servidor para el control de turnos personalizados.
 * Todas las consultas administrativas pasan por RLS (`is_admin()`).
 */

import { getSupabaseServerClient } from "@/lib/supabase/server";
import { DataReadError, checkedRead } from "@/lib/data/read-result";
import {
  DEFAULT_TRAINER_SHIFT_SETTINGS,
  classifyMomentShift,
  emptyShiftControlData,
  evaluateThermometerStatus,
  getManaguaDateParts,
  normalizeTimeHHMM,
  oppositeShift,
  rowToShiftSettings,
  type ClientVisitPattern,
  type OverlapEventKind,
  type PersonalTrainingOverlapEvent,
  type PersonalTrainingThermometerRow,
  type TrainerFloorActivityRow,
  type TrainerFloorRow,
  type TrainerShiftControlData,
  type TrainerShiftException,
  type TrainerShiftNotice,
  type WorkShift,
} from "./shift-control";

function addDaysIso(isoDay: string, delta: number): string {
  const [y, m, d] = isoDay.split("-").map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

/**
 * Carga la configuración de horarios, excepciones, termómetro del mes,
 * últimos registros de coincidencia y patrones de asistencia de 30 días.
 */
export async function getTrainerShiftControlAdmin(): Promise<TrainerShiftControlData> {
  return checkedRead("TRAINER_SHIFT_CONTROL", async () => {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return emptyShiftControlData();

    const now = new Date();
    const base = emptyShiftControlData(now);
    const today = base.todayLocal;
    const monthStart = `${today.slice(0, 7)}-01`;
    const lookback30 = addDaysIso(today, -30);
    const exceptionFrom = addDaysIso(today, -30);

    const [cfgRes, excRes, evtRes, ptRes, shiftsRes, visitsRes, trainersRes, measuresRes] = await Promise.all([
      supabase
        .from("trainer_shift_settings")
        .select("morning_start, morning_end, evening_start, evening_end, apply_saturdays")
        .eq("id", 1)
        .abortSignal(AbortSignal.timeout(15000))
        .maybeSingle(),
      supabase
        .from("trainer_shift_exceptions")
        .select("id, trainer_id, exception_date, reason, trainer:profiles!trainer_id(full_name)")
        .gte("exception_date", exceptionFrom)
        .order("exception_date", { ascending: true })
        .limit(200)
        .abortSignal(AbortSignal.timeout(15000)),
      supabase
        .from("personal_training_overlap_events")
        .select(
          "id, event_kind, trainer_id, client_id, local_day, local_time, trainer_shift, detected_shift, detail, created_at, trainer:profiles!trainer_id(full_name), client:gym_clients!client_id(full_name)",
        )
        .gte("local_day", lookback30)
        .order("local_day", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(80)
        .abortSignal(AbortSignal.timeout(15000)),
      supabase
        .from("client_personal_training")
        .select(
          "client_id, trainer_id, service_active, trainer:profiles!trainer_id(full_name), client:gym_clients!client_id(full_name)",
        )
        .eq("service_active", true)
        .abortSignal(AbortSignal.timeout(15000)),
      supabase
        .from("trainer_work_shifts")
        .select("trainer_id, usual_shift")
        .abortSignal(AbortSignal.timeout(15000)),
      supabase
        .from("client_visits")
        .select("client_id, local_day, visited_at")
        .gte("local_day", lookback30)
        .order("visited_at", { ascending: false })
        .limit(4000)
        .abortSignal(AbortSignal.timeout(15000)),
      supabase
        .from("profiles")
        .select("id, full_name")
        .eq("role", "trainer")
        .order("full_name", { ascending: true })
        .abortSignal(AbortSignal.timeout(15000)),
      supabase
        .from("body_measurements")
        .select("recorded_by, client_id")
        .gte("measured_on", monthStart)
        .not("recorded_by", "is", null)
        .limit(4000)
        .abortSignal(AbortSignal.timeout(15000)),
    ]);

    if (cfgRes.error) throw new DataReadError("TRAINER_SHIFT_CFG", cfgRes.error.code);
    if (excRes.error) throw new DataReadError("TRAINER_SHIFT_EXC", excRes.error.code);
    if (evtRes.error) throw new DataReadError("TRAINER_SHIFT_EVT", evtRes.error.code);
    if (ptRes.error) throw new DataReadError("TRAINER_SHIFT_PT", ptRes.error.code);
    if (shiftsRes.error) throw new DataReadError("TRAINER_SHIFT_WORK", shiftsRes.error.code);
    if (visitsRes.error) throw new DataReadError("TRAINER_SHIFT_VISITS", visitsRes.error.code);
    if (trainersRes.error) throw new DataReadError("TRAINER_SHIFT_PROFILES", trainersRes.error.code);
    if (measuresRes.error) throw new DataReadError("TRAINER_SHIFT_MEASURES", measuresRes.error.code);

    const settings = rowToShiftSettings(cfgRes.data as Record<string, unknown> | null);

    const exceptions: TrainerShiftException[] = (
      (excRes.data ?? []) as Array<Record<string, unknown>>
    ).map((r) => {
      const trainer = r.trainer as { full_name?: string | null } | null;
      return {
        id: String(r.id),
        trainerId: String(r.trainer_id),
        trainerName: trainer?.full_name?.trim() || "Sin nombre",
        exceptionDate: String(r.exception_date),
        reason: String(r.reason ?? ""),
      };
    });

    const exceptionKeySet = new Set(
      exceptions.map((e) => `${e.trainerId}:${e.exceptionDate}`),
    );

    const events: PersonalTrainingOverlapEvent[] = (
      (evtRes.data ?? []) as Array<Record<string, unknown>>
    ).map((r) => {
      const trainer = r.trainer as { full_name?: string | null } | null;
      const client = r.client as { full_name?: string | null } | null;
      return {
        id: String(r.id),
        eventKind: r.event_kind as OverlapEventKind,
        trainerId: String(r.trainer_id),
        trainerName: trainer?.full_name?.trim() || "Sin nombre",
        clientId: String(r.client_id),
        clientName: client?.full_name?.trim() || "Sin nombre",
        localDay: String(r.local_day),
        localTime: String(r.local_time),
        trainerShift: (r.trainer_shift === "evening" ? "evening" : "morning") as WorkShift,
        detectedShift: (r.detected_shift === "evening" ? "evening" : "morning") as WorkShift,
        detail: String(r.detail ?? ""),
        createdAt: String(r.created_at),
      };
    });

    const shiftByTrainer = new Map<string, WorkShift>();
    for (const r of (shiftsRes.data ?? []) as Array<Record<string, unknown>>) {
      shiftByTrainer.set(
        String(r.trainer_id),
        r.usual_shift === "evening" ? "evening" : "morning",
      );
    }

    // Patrón de 30 días por cliente (aviso preventivo al asignar/activar personalizado)
    // y visitas del mes en curso para el termómetro.
    const clientPatterns30d: Record<string, ClientVisitPattern> = {};
    const monthVisitsByClient = new Map<
      string,
      Array<{ localDay: string; shift: WorkShift }>
    >();

    for (const v of (visitsRes.data ?? []) as Array<Record<string, unknown>>) {
      const clientId = String(v.client_id ?? "");
      const visitedAtRaw = String(v.visited_at ?? "");
      if (!clientId || !visitedAtRaw) continue;
      const visitedAt = new Date(visitedAtRaw);
      if (Number.isNaN(visitedAt.getTime())) continue;

      const shift = classifyMomentShift(visitedAt, settings);
      let pattern = clientPatterns30d[clientId];
      if (!pattern) {
        pattern = { morning: 0, evening: 0, other: 0, totalClassified: 0 };
        clientPatterns30d[clientId] = pattern;
      }
      if (shift === "morning") {
        pattern.morning += 1;
        pattern.totalClassified += 1;
      } else if (shift === "evening") {
        pattern.evening += 1;
        pattern.totalClassified += 1;
      } else {
        pattern.other += 1;
      }

      const localDay = String(v.local_day ?? getManaguaDateParts(visitedAt).localDay);
      if (shift && localDay >= monthStart) {
        const list = monthVisitsByClient.get(clientId) ?? [];
        list.push({ localDay, shift });
        monthVisitsByClient.set(clientId, list);
      }
    }

    // Conteo de ediciones en pleno turno durante el mes actual.
    const monthEditsByPair = new Map<string, number>();
    for (const ev of events) {
      if (ev.eventKind === "check_in" || ev.localDay < monthStart) continue;
      const key = `${ev.trainerId}:${ev.clientId}`;
      monthEditsByPair.set(key, (monthEditsByPair.get(key) ?? 0) + 1);
    }

    const thermometer: PersonalTrainingThermometerRow[] = (
      (ptRes.data ?? []) as Array<Record<string, unknown>>
    )
      .map((r) => {
        const trainerId = String(r.trainer_id);
        const clientId = String(r.client_id);
        const trainer = r.trainer as { full_name?: string | null } | null;
        const client = r.client as { full_name?: string | null } | null;
        const trainerShift = shiftByTrainer.get(trainerId) ?? "morning";
        const expected = oppositeShift(trainerShift);

        let sameShiftVisits = 0;
        let oppositeShiftVisits = 0;
        for (const visit of monthVisitsByClient.get(clientId) ?? []) {
          if (visit.shift === trainerShift) {
            if (!exceptionKeySet.has(`${trainerId}:${visit.localDay}`)) {
              sameShiftVisits += 1;
            }
          } else if (visit.shift === expected) {
            oppositeShiftVisits += 1;
          }
        }

        const editsDuringShift = monthEditsByPair.get(`${trainerId}:${clientId}`) ?? 0;
        return {
          trainerId,
          trainerName: trainer?.full_name?.trim() || "Sin nombre",
          clientId,
          clientName: client?.full_name?.trim() || "Sin nombre",
          trainerShift,
          oppositeShiftVisits,
          sameShiftVisits,
          editsDuringShift,
          status: evaluateThermometerStatus(
            sameShiftVisits,
            oppositeShiftVisits,
            editsDuringShift,
          ),
        };
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === "revisar" ? -1 : 1;
        if (b.sameShiftVisits !== a.sameShiftVisits) {
          return b.sameShiftVisits - a.sameShiftVisits;
        }
        return a.trainerName.localeCompare(b.trainerName, "es");
      });

    // Seguimiento en piso del mes: cuántas mediciones tomó cada entrenador.
    const activePersonalPairs = new Set(
      ((ptRes.data ?? []) as Array<Record<string, unknown>>).map(
        (r) => `${String(r.trainer_id)}:${String(r.client_id)}`,
      ),
    );
    const activityMap = new Map<
      string,
      { trainerName: string; floor: number; personalized: number; clients: Set<string> }
    >();
    for (const tr of (trainersRes.data ?? []) as Array<Record<string, unknown>>) {
      activityMap.set(String(tr.id), {
        trainerName: String(tr.full_name ?? "").trim() || "Sin nombre",
        floor: 0,
        personalized: 0,
        clients: new Set<string>(),
      });
    }
    for (const m of (measuresRes.data ?? []) as Array<Record<string, unknown>>) {
      const recBy = String(m.recorded_by ?? "");
      const cId = String(m.client_id ?? "");
      const entry = activityMap.get(recBy);
      if (!entry || !cId) continue;
      entry.clients.add(cId);
      if (activePersonalPairs.has(`${recBy}:${cId}`)) {
        entry.personalized += 1;
      } else {
        entry.floor += 1;
      }
    }
    const floorActivity: TrainerFloorActivityRow[] = Array.from(activityMap.entries())
      .map(([trainerId, entry]) => ({
        trainerId,
        trainerName: entry.trainerName,
        floorMeasurements: entry.floor,
        personalizedMeasurements: entry.personalized,
        uniqueClients: entry.clients.size,
      }))
      .sort(
        (a, b) =>
          b.floorMeasurements - a.floorMeasurements ||
          b.uniqueClients - a.uniqueClients ||
          a.trainerName.localeCompare(b.trainerName, "es"),
      );

    return {
      settings,
      exceptions,
      events,
      thermometer,
      floorActivity,
      clientPatterns30d,
      monthLabel: base.monthLabel,
      todayLocal: today,
    };
  });
}

/**
 * Lista de piso para el entrenador: todos los socios ACTIVOS (sin teléfono,
 * correo, notas médicas ni precios), marcando cuáles son sus personalizados.
 */
export async function getTrainerFloorRoster(): Promise<TrainerFloorRow[]> {
  return checkedRead("TRAINER_FLOOR_ROSTER", async () => {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return [];
    const { data, error } = await supabase
      .rpc("trainer_floor_roster")
      .abortSignal(AbortSignal.timeout(15000));
    if (error) throw new DataReadError("TRAINER_FLOOR_ROSTER", error.code);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      clientId: String(row.client_id),
      fullName: String(row.full_name ?? "").trim() || "Sin nombre",
      planName: typeof row.plan_name === "string" && row.plan_name.trim() ? row.plan_name.trim() : null,
      visits30d: Number(row.visits_30d ?? 0),
      visitedToday: row.visited_today === true,
      lastMeasuredOn: typeof row.last_measured_on === "string" ? row.last_measured_on : null,
      isMyPersonalized: row.is_my_personalized === true,
      isAssigned: row.is_assigned === true,
    }));
  });
}

/**
 * Aviso transparente para el entrenador al abrir la ficha de un socio personalizado.
 * No expone conteos ni registros de auditoría.
 */
export async function getPersonalTrainingShiftNotice(
  clientId: string,
): Promise<TrainerShiftNotice | null> {
  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const { data, error } = await supabase.rpc("personal_training_shift_notice", {
      p_client: clientId,
    });
    if (error || !data || typeof data !== "object") return null;
    const raw = data as Record<string, unknown>;
    if (raw.active !== true) return null;
    const usualShift: WorkShift = raw.usual_shift === "evening" ? "evening" : "morning";
    return {
      active: true,
      usualShift,
      personalShift: oppositeShift(usualShift),
      inWorkShiftNow: raw.in_work_shift_now === true,
      hasExceptionToday: raw.has_exception_today === true,
      morningStart: normalizeTimeHHMM(
        String(raw.morning_start ?? ""),
        DEFAULT_TRAINER_SHIFT_SETTINGS.morningStart,
      ),
      morningEnd: normalizeTimeHHMM(
        String(raw.morning_end ?? ""),
        DEFAULT_TRAINER_SHIFT_SETTINGS.morningEnd,
      ),
      eveningStart: normalizeTimeHHMM(
        String(raw.evening_start ?? ""),
        DEFAULT_TRAINER_SHIFT_SETTINGS.eveningStart,
      ),
      eveningEnd: normalizeTimeHHMM(
        String(raw.evening_end ?? ""),
        DEFAULT_TRAINER_SHIFT_SETTINGS.eveningEnd,
      ),
      applySaturdays: raw.apply_saturdays === true,
    };
  } catch {
    return null;
  }
}
