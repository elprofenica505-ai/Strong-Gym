import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/queries";
import { saveMemberWorkout } from "@/lib/exercises/queries";
import { sameOrigin } from "@/lib/security/same-origin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

const bodySchema = z.object({
  routineName: z.string().trim().min(1).max(120),
  routineType: z.enum(["standard", "personalized", "personal"]),
  durationMinutes: z.number().int().min(1).max(360).nullable(),
  notes: z.string().trim().max(500).nullable(),
  exercises: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    sets: z.array(z.object({
      reps: z.number().int().min(0).max(1000),
      weightKg: z.number().min(0).max(1000).nullable(),
      completed: z.boolean(),
    }).strict()).min(1).max(20),
  }).strict()).min(1).max(40),
}).strict();

const MESSAGES: Record<string, string> = {
  AUTH: "Iniciá sesión para guardar tu entrenamiento.",
  NO_ACTIVE_MEMBER: "Esta función está disponible para socios con ficha activa.",
  AGE_RESTRICTED: "El registro de entrenamientos está disponible para mayores de 18 años.",
  INVALID: "Revisá los datos del entrenamiento e intentá de nuevo.",
  UNKNOWN: "No pudimos guardar el entrenamiento. Reintentá en un momento.",
};

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ code: "ORIGIN" }, 403);
  const user = await getCurrentUser();
  if (!user) return reply({ code: "AUTH", message: MESSAGES.AUTH }, 403);

  const body: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return reply({ code: "INVALID", message: MESSAGES.INVALID }, 422);

  const result = await saveMemberWorkout(parsed.data);
  if (!result.ok) {
    const code = Object.keys(MESSAGES).find((key) => key !== "UNKNOWN" && result.code.includes(key)) ?? "UNKNOWN";
    const status = code === "AUTH" ? 403 : code === "NO_ACTIVE_MEMBER" || code === "AGE_RESTRICTED" ? 409 : code === "INVALID" ? 422 : 503;
    return reply({ code, message: MESSAGES[code] }, status);
  }
  return reply({ ok: true, id: result.id });
}
