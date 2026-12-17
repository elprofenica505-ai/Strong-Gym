import { NextResponse } from "next/server";
import { z } from "zod";
import { inviteLeadByEmail } from "@/lib/auth/lead-invite";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { clientIp, isHoneypotFilled } from "@/lib/antispam";
import { checkRateLimit, rateLimitHeaders, WRITE_RULES } from "@/lib/security/rate-limit";
import { sameOrigin } from "@/lib/security/same-origin";
import { notifyCajaTrialLead } from "@/lib/alerts/dispatch";

export const dynamic = "force-dynamic";

const responseHeaders = { "Cache-Control": "private, no-store" };
const HOUR_MS = 60 * 60 * 1000;
/** Topes extra para no saturar el correo SMTP desde un formulario público. */
const INVITE_EMAIL_RULE = { limit: 1, windowMs: HOUR_MS };
const INVITE_IP_RULE = { limit: 3, windowMs: HOUR_MS };
const INVITE_GLOBAL_RULE = { limit: 25, windowMs: HOUR_MS };

const trialSchema = z.object({
  name: z.string().trim().min(2, "name").max(120, "name"),
  phone: z
    .string()
    .trim()
    .min(6, "phone")
    .max(40, "phone")
    .refine((v) => v.replace(/\D/g, "").length >= 6, "phone"),
  email: z.string().trim().toLowerCase().email("email").max(180, "email"),
  interest: z.enum(["gym", "boxing", "dance", "all"]).optional().default("gym"),
  locale: z.enum(["es", "en"]).optional().default("es"),
  /** Campo trampa: si viene completo, es un bot. */
  website: z.string().max(500).optional().nullable(),
});

/** Interés guardado como texto legible para el panel (no la clave del dict). */
const interestLabel: Record<string, Record<"es" | "en", string>> = {
  gym: { es: "Gimnasio / pesas", en: "Gym / weights" },
  boxing: { es: "Boxeo", en: "Boxing" },
  dance: { es: "Bailoterapia / Zumba", en: "Dance cardio / Zumba" },
  all: { es: "Todo", en: "Everything" },
};

/**
 * POST /api/trial → «clase de prueba»: alta idempotente de lead (00100).
 *
 * Mismo molde que /api/contact: mismo origen, honeypot, límite por IP en la
 * base (00098) y validación con zod. Responde sólo `{ ok: true }` — nunca
 * datos de la persona ni id del lead (eso es información privada).
 */
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json({ error: "ORIGIN" }, { status: 403 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID" }, { status: 400 });
  }

  const parsed = trialSchema.safeParse(payload);
  if (parsed.success && isHoneypotFilled(parsed.data.website)) {
    // Robot: respondemos OK para no darle pistas, pero no guardamos nada.
    return NextResponse.json({ ok: true });
  }

  const ip = clientIp(request);
  const limit = await checkRateLimit({
    scope: "trial",
    raw: ip,
    rule: WRITE_RULES.publicForm,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "RATE_LIMIT", retryAfterSeconds: limit.retryAfterSeconds },
      { status: 429, headers: rateLimitHeaders(limit.retryAfterSeconds) },
    );
  }

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "INVALID",
        fields: parsed.error.issues.map((i) => i.path.join(".")),
      },
      { status: 422 },
    );
  }

  const { website: _website, ...data } = parsed.data;

  if (!isSupabaseConfigured) {
    // Sin base no se simula un alta exitosa.
    return NextResponse.json(
      {
        error: "DEMO",
        message:
          "Esta acción requiere Supabase conectado; no se guardó información.",
      },
      { status: 503 },
    );
  }

  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase)
      return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });

    const { data: leadId, error } = await supabase.rpc("embudo_guardar_lead", {
      p_full_name: data.name,
      p_phone: data.phone,
      p_email: data.email,
      p_source: "landing",
      p_interest: interestLabel[data.interest][data.locale],
      p_locale: data.locale,
    });

    if (error) {
      // RATE_LIMIT viene del RPC (teléfono muy repetido): se traduce a 429.
      if (error.message?.includes("RATE_LIMIT")) {
        return NextResponse.json(
          { error: "RATE_LIMIT", retryAfterSeconds: 3600 },
          { status: 429, headers: rateLimitHeaders(3600) },
        );
      }
      return NextResponse.json({ error: "UNKNOWN" }, { status: 500 });
    }

    // Invitación automática de Supabase Auth (mejor esfuerzo, sin enumerar
    // cuentas ni bloquear el alta del prospecto si el correo ya existe o la
    // clave de servidor aún no está configurada).
    try {
      const emailLimit = await checkRateLimit({
        scope: "trial_invite_email",
        raw: data.email,
        rule: INVITE_EMAIL_RULE,
        client: supabase,
      });
      if (emailLimit.allowed) {
        const ipInviteLimit = await checkRateLimit({
          scope: "trial_invite_ip",
          raw: ip,
          rule: INVITE_IP_RULE,
          client: supabase,
        });
        if (ipInviteLimit.allowed) {
          const globalLimit = await checkRateLimit({
            scope: "trial_invite_global",
            raw: "all",
            rule: INVITE_GLOBAL_RULE,
            client: supabase,
          });
          if (globalLimit.allowed) {
            await inviteLeadByEmail({
              leadId: typeof leadId === "string" ? leadId : null,
              email: data.email,
              fullName: data.name,
              phone: data.phone,
              locale: data.locale,
              force: false,
            });
          }
        }
      }
    } catch {
      console.warn("[trial] No se pudo completar la invitación automática");
    }

    await notifyCajaTrialLead({
      leadId: typeof leadId === "string" ? leadId : null,
      fullName: data.name,
      phone: data.phone,
      email: data.email,
      interest: interestLabel[data.interest][data.locale],
    });

    return NextResponse.json({ ok: true }, { headers: responseHeaders });
  } catch {
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  }
}
