import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessPanel, isAdminRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { parseGoalForm, parseMeasurementForm, parseRoutineExercises, DAY_KEYS } from "@/lib/progress/forms";
import { sameOrigin } from "@/lib/security/same-origin";
import { checkRateLimit, rateLimited, WRITE_RULES } from "@/lib/security/rate-limit";
import { notifyOwnerPersonalTrainingEdit } from "@/lib/alerts/dispatch";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("measurement"),
    clientId: z.string().uuid(),
    confirmed: z.boolean().optional(),
    data: z.record(z.string(), z.unknown()),
  }),
  z.object({
    action: z.literal("goal"),
    clientId: z.string().uuid(),
    data: z.record(z.string(), z.unknown()),
  }),
  z.object({
    action: z.literal("height_correct"),
    clientId: z.string().uuid(),
    heightCm: z.number().positive().max(250),
    reason: z.string().trim().min(5).max(200),
  }),
  z.object({
    action: z.literal("routine"),
    clientId: z.string().uuid(),
    name: z.string().min(2).max(80),
    days: z.array(z.enum(DAY_KEYS)).min(1).max(7),
    exercisesText: z.string().max(6000),
  }),
]);

const messages: Record<string, [string, number]> = {
  AUTH: ["No tenés permiso para cambiar los datos de este cliente. Revisá tu sesión (verificación en dos pasos) o tu acceso.", 403],
  VALUES_INVALID: ["Los datos de la medición no tienen el formato correcto.", 422],
  ALTURA_INVALIDA: ["La altura debe estar entre 1 y 250 cm.", 422],
  MOTIVO_REQUERIDO: ["Escribí el motivo de la corrección (mínimo 5 caracteres).", 422],
  NOT_FOUND: ["No encontramos la ficha de este cliente.", 404],
};

/**
 * Medidas, metas y rutinas de un cliente. La regla dura vive en la base (00039):
 * RLS y las funciones de escritura. Aquí se valida el formato y los avisos.
 * Caja registra medidas; metas y rutinas las cambia el administrador o el entrenador asignado.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json({ error: "ORIGIN" }, { status: 403, headers });
  const user = await getCurrentUser();
  if (!user || !canAccessPanel(user)) {
    return NextResponse.json({ error: "AUTH", message: messages.AUTH[0] }, { status: 403, headers });
  }

  // Freno por cuenta, antes de leer el cuerpo: martillar el botón no gasta CPU.
  const limit = await checkRateLimit({ scope: "progress", raw: user.id, rule: WRITE_RULES.progress });
  if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID", message: "Revisá los datos del formulario." }, { status: 422, headers });
  }
  const body = parsed.data;
  // Corregir la altura de la ficha es exclusivo de administración (admin o superadmin; la base también lo exige).
  if (body.action === "height_correct" && !isAdminRole(user.role)) {
    return NextResponse.json({ error: "AUTH", message: messages.AUTH[0] }, { status: 403, headers });
  }

  let rpc: { name: string; args: Record<string, unknown> };
  if (body.action === "measurement") {
    const result = parseMeasurementForm(body.data);
    if (!result.ok) return NextResponse.json({ error: "INVALID", message: result.errors.join(" ") }, { status: 422, headers });
    if (result.data.needsConfirmation.length > 0 && body.confirmed !== true) {
      return NextResponse.json(
        { error: "CONFIRM", message: "Hay valores fuera del rango habitual. Confirmalos para guardar.", fields: result.data.needsConfirmation },
        { status: 409, headers },
      );
    }
    const v = result.data.values;
    rpc = {
      name: "record_body_measurement",
      args: {
        p_client: body.clientId,
        p_measured_on: result.data.measuredOn,
        p_weight: result.data.weightKg,
        p_height: result.data.heightCm,
        p_values: v,
        p_notes: result.data.notes,
      },
    };
  } else if (body.action === "goal") {
    const result = parseGoalForm(body.data);
    if (!result.ok) return NextResponse.json({ error: "INVALID", message: result.errors.join(" ") }, { status: 422, headers });
    rpc = {
      name: "set_client_goal",
      args: {
        p_client: body.clientId,
        p_goal_type: result.data.goalType,
        p_other_label: result.data.otherLabel,
        p_starts_on: result.data.startsOn,
        p_target_date: result.data.targetDate,
        p_target_weight: result.data.targetWeightKg,
      },
    };
  } else if (body.action === "height_correct") {
    rpc = {
      name: "admin_corregir_altura",
      args: { p_client: body.clientId, p_height: body.heightCm, p_motivo: body.reason },
    };
  } else {
    const ex = parseRoutineExercises(body.exercisesText);
    if (!ex.ok) return NextResponse.json({ error: "INVALID", message: ex.errors.join(" ") }, { status: 422, headers });
    rpc = {
      name: user.role === "trainer" ? "set_client_personal_routine" : "set_client_routine",
      args: { p_client: body.clientId, p_name: body.name, p_days: body.days, p_exercises: ex.data },
    };
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "UNAVAILABLE", message: "No hay conexión con la base de datos." }, { status: 503, headers });
  }
  const { error } = await supabase.rpc(rpc.name, rpc.args);
  if (error) {
    if (error.message?.startsWith("ALTURA_DISTINTA")) {
      return NextResponse.json(
        { error: "HEIGHT_CONFLICT", message: "La ficha ya tiene otra altura registrada. Para corregirla, consultá al administrador. No se guardó nada." },
        { status: 409, headers },
      );
    }
    const known = messages[error.message ?? ""];
    if (known) return NextResponse.json({ error: error.message, message: known[0] }, { status: known[1], headers });
    // Restricciones de la base (límites, plazo, fechas): mensaje seguro, sin SQL.
    if (error.code === "23514" || error.code === "23502" || error.code === "22P02" || error.code === "23505") {
      return NextResponse.json(
        { error: "RULE", message: "La base no aceptó esos datos. Revisá plazos, fechas y valores; no se guardó nada." },
        { status: 422, headers },
      );
    }
    console.error(`[progress ${rpc.name}] falló`, { code: error.code });
    return NextResponse.json({ error: "UNKNOWN", message: "No se pudo guardar. No se modificó ningún dato." }, { status: 500, headers });
  }
  if (
    user.role === "trainer" &&
    (body.action === "routine" || body.action === "goal" || body.action === "measurement")
  ) {
    await notifyOwnerPersonalTrainingEdit({
      trainerId: user.id,
      trainerName: user.fullName || user.email || "Entrenador",
      clientId: body.clientId,
      action: body.action,
      detail: body.action === "routine" ? body.name : undefined,
    });
  }
  return NextResponse.json({ ok: true }, { headers });
}
