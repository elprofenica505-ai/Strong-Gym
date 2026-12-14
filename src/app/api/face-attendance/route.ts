import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessPanel, isStaffRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/security/same-origin";
import { FACE_ATTENDANCE_CONSENT_VERSION } from "@/lib/face-attendance/config";
import { FACE_ATTENDANCE_ENABLED } from "@/lib/face-attendance/feature";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
const descriptorSchema = z.array(z.number().finite().min(-2).max(2)).length(128);
const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept-consent"), version: z.literal(FACE_ATTENDANCE_CONSENT_VERSION) }),
  z.object({ action: z.literal("enroll"), descriptor: descriptorSchema }),
  z.object({ action: z.literal("revoke-consent") }),
  z.object({ action: z.literal("check-in"), descriptor: descriptorSchema }),
]);

function unavailable() {
  return reply({ error: "El reconocimiento facial está desactivado y pendiente de aprobación." }, 404);
}
function mapRpcError(error: { code?: string; message?: string }) {
  const code = error.message ?? "";
  const messages: Record<string, [string, number]> = {
    AUTH: ["Iniciá sesión con una cuenta autorizada.", 403],
    CLIENT_NOT_FOUND: ["No encontramos una ficha de cliente asociada a esta cuenta.", 404],
    AGE_RESTRICTED: ["Esta versión de prueba sólo admite clientes adultos. Usá el registro manual.", 403],
    INACTIVE: ["La ficha no está activa; revisá el estado antes de continuar.", 409],
    CONSENT_REQUIRED: ["Aceptá el consentimiento facial vigente antes de enrolar el rostro.", 409],
    CONSENT_VERSION: ["El consentimiento facial no está disponible en esta versión.", 409],
    INVALID_DESCRIPTOR: ["No se pudo validar la captura facial. Intentá de nuevo.", 422],
    FEATURE_DISABLED: ["El piloto facial sigue desactivado y pendiente de aprobación.", 404],
  };
  const known = messages[code];
  if (known) return reply({ error: known[0], code }, known[1]);
  console.error("[face-attendance] RPC rechazado", { code: /^[A-Z0-9]{5,12}$/.test(error.code ?? "") ? error.code : "UNKNOWN" });
  return reply({ error: "No se pudo completar la operación facial. Usá el registro manual y avisá al administrador." }, 503);
}

export async function GET(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Origen no permitido." }, 403);
  const user = await getCurrentUser();
  if (!user) return reply({ error: "Iniciá sesión para continuar." }, 401);
  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "La cuenta requiere Supabase conectado." }, 503);
  const { data, error } = await db.rpc(isStaffRole(user.role) ? "face_attendance_feature_status" : "client_face_consent_status");
  if (error) return mapRpcError(error);
  return reply({ data });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Origen no permitido." }, 403);
  const user = await getCurrentUser();
  if (!user) return reply({ error: "Iniciá sesión para continuar." }, 401);
  const body: unknown = await request.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return reply({ error: "La captura o acción no es válida." }, 422);

  const action = parsed.data;
  if (!FACE_ATTENDANCE_ENABLED && action.action !== "revoke-consent") return unavailable();
  const staffAction = action.action === "check-in";
  if (staffAction) {
    if (!canAccessPanel(user)) return reply({ error: "No tenés acceso a recepción." }, 403);
  } else if (isStaffRole(user.role)) {
    return reply({ error: "El consentimiento y el enrolamiento son sólo para cuentas de cliente." }, 403);
  }

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "La operación facial requiere Supabase conectado." }, 503);
  const rpc = action.action === "accept-consent"
    ? db.rpc("client_face_accept_consent", { p_version: action.version })
    : action.action === "enroll"
      ? db.rpc("client_face_enroll", { p_descriptor: action.descriptor })
      : action.action === "revoke-consent"
        ? db.rpc("client_face_revoke_consent")
        : db.rpc("client_face_check_in", { p_descriptor: action.descriptor });
  const { data, error } = await rpc;
  if (error) return mapRpcError(error);
  return reply({ data });
}
