import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/queries";
import {
  finishWorkoutSession,
  logWorkoutSet,
  startWorkoutSession,
  unlogWorkoutSet,
} from "@/lib/exercises/session";
import { sameOrigin } from "@/lib/security/same-origin";
import { checkRateLimit, rateLimited, WRITE_RULES } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: noStore });

/**
 * Sesión guiada del cliente (EX-09): arrancar, registrar/quitar series y
 * terminar con el resumen.
 *
 * La ruta no decide de quién es la sesión: la base resuelve el cliente por el
 * perfil de la sesión (`gym_clients.profile_id`) y valida que la sesión le
 * pertenezca (`SESSION_NOT_FOUND` si no). El navegador sólo manda el id de la
 * sesión que él mismo recibió al arrancar, nunca un `client_id`.
 *
 * El límite de abuso (SEG-07) usa la regla de progreso: 60 pedidos cada 10
 * minutos por persona. Una sesión real registra ~40 series en una hora, muy
 * lejos del tope; el tope es para un robot martillando el botón.
 */

// `.strict()`: un campo que no corresponde (por ejemplo `clientId`) se rechaza
// en vez de ignorarse en silencio. La base resuelve al cliente por la sesión.
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
  }).strict(),
  z.object({
    action: z.literal("log"),
    sessionId: z.string().uuid(),
    exerciseId: z.string().trim().min(1).max(80),
    setNumber: z.number().int().min(1).max(50),
    reps: z.number().int().min(1).max(999),
    weightKg: z.number().min(0).max(999.99).nullable().optional(),
  }).strict(),
  z.object({
    action: z.literal("unlog"),
    sessionId: z.string().uuid(),
    exerciseId: z.string().trim().min(1).max(80),
    setNumber: z.number().int().min(1).max(50),
  }).strict(),
  z.object({
    action: z.literal("finish"),
    sessionId: z.string().uuid(),
  }).strict(),
]);

const MESSAGES: Record<string, string> = {
  AUTH: "Iniciá sesión para registrar tu entrenamiento.",
  NO_CLIENT:
    "Para registrar tu sesión necesitás ficha de cliente en el gimnasio. Pedile a recepción que la vincule a tu cuenta.",
  NO_ROUTINE: "Primero armá tu rutina en «Mi rutina»: sin ejercicios no hay sesión que guiarte.",
  SESSION_NOT_FOUND: "Esa sesión ya no está disponible. Empezá una nueva desde «Mi rutina».",
  SESSION_CLOSED: "La sesión ya terminó. Empezá una nueva para seguir registrando.",
  NOT_FOUND: "Ese ejercicio ya no está en la biblioteca. Volvé a tu rutina y elegí otro.",
  INVALID: "Revisá los datos: entre 1 y 50 series, repeticiones entre 1 y 999, peso hasta 999,99 kg.",
  UNKNOWN: "No pudimos guardar el cambio. Reintentá en un momento.",
};

const STATUS: Record<string, number> = {
  AUTH: 403,
  NO_CLIENT: 409,
  NO_ROUTINE: 409,
  SESSION_NOT_FOUND: 404,
  SESSION_CLOSED: 409,
  NOT_FOUND: 404,
  INVALID: 422,
};

function errorReply(code: string) {
  const key =
    Object.keys(MESSAGES).find((item) => item !== "UNKNOWN" && code.includes(item)) ??
    "UNKNOWN";
  return reply({ code: key, message: MESSAGES[key] }, STATUS[key] ?? 503);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ code: "ORIGIN" }, 403);

  const user = await getCurrentUser();
  if (!user) return reply({ code: "AUTH", message: MESSAGES.AUTH }, 403);

  const body: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return reply({ code: "INVALID", message: MESSAGES.INVALID }, 422);

  // Contador compartido por persona (SEG-07). Sólo se cuenta con sesión: sin
  // ella ya se respondió 403 arriba.
  const limit = await checkRateLimit({
    scope: "workout",
    raw: user.id,
    rule: WRITE_RULES.progress,
  });
  if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

  const data = parsed.data;
  if (data.action === "start") {
    const result = await startWorkoutSession();
    if (!result.ok) return errorReply(result.code);
    return reply({ ok: true, session: result.session, resumed: result.resumed });
  }

  if (data.action === "log") {
    const result = await logWorkoutSet({
      sessionId: data.sessionId,
      exerciseId: data.exerciseId,
      setNumber: data.setNumber,
      reps: data.reps,
      weightKg: data.weightKg ?? null,
    });
    if (!result.ok) return errorReply(result.code);
    return reply({ ok: true, set: result.set });
  }

  if (data.action === "unlog") {
    const result = await unlogWorkoutSet({
      sessionId: data.sessionId,
      exerciseId: data.exerciseId,
      setNumber: data.setNumber,
    });
    if (!result.ok) return errorReply(result.code);
    return reply({ ok: true });
  }

  const result = await finishWorkoutSession(data.sessionId);
  if (!result.ok) return errorReply(result.code);
  return reply({ ok: true, discarded: result.discarded, summary: result.summary });
}
