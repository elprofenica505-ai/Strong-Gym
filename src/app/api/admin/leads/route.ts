import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessPanel, isFinanceRole } from "@/lib/auth/current-user";
import { inviteLeadByEmail } from "@/lib/auth/lead-invite";
import { getCurrentUser } from "@/lib/data/queries";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { gymNow } from "@/lib/schedule";
import { checkRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { sameOrigin } from "@/lib/security/same-origin";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };
const ADMIN_INVITE_RULE = { limit: 2, windowMs: 10 * 60 * 1000 };

const statusSchema = z.enum([
  "nuevo",
  "contactado",
  "interesado",
  "visitado",
  "cliente",
  "descartado",
]);

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    id: z.string().uuid(),
    status: statusSchema,
    /** Fecha YYYY-MM-DD; null/omiso = no cambia (salvo clearFollowUp). */
    nextFollowUp: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullish(),
    clearFollowUp: z.boolean().optional(),
    notes: z.string().trim().max(2000).nullish(),
  }),
  z.object({
    action: z.literal("from-message"),
    messageId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("invite"),
    id: z.string().uuid(),
  }),
]);

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

/** Hoy en el huso del gimnasio, como YYYY-MM-DD. */
function todayISO() {
  const now = gymNow();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mm}-${dd}`;
}

async function requireStaff() {
  const user = await getCurrentUser();
  if (!user) return { error: reply({ error: "AUTH" }, 401) };
  if (!canAccessPanel(user) || !isFinanceRole(user.role)) {
    return { error: reply({ error: "AUTH" }, 403) };
  }
  return { user };
}

/**
 * GET /api/admin/leads → lista de interesados (RLS: sólo personal con MFA)
 * + conteo de «seguimiento pendiente» (fecha de hoy o vencida, sin cerrar).
 */
export async function GET() {
  const gate = await requireStaff();
  if (gate.error) return gate.error;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);

  const { data, error } = await db
    .from("embudo_leads")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return reply({ error: "UNKNOWN" }, 500);

  const today = todayISO();
  const leads = data ?? [];
  const pendingFollowUp = leads.filter(
    (lead) =>
      lead.next_follow_up != null &&
      String(lead.next_follow_up).slice(0, 10) <= today &&
      lead.status !== "cliente" &&
      lead.status !== "descartado",
  ).length;

  return reply({ leads, pendingFollowUp });
}

/**
 * POST /api/admin/leads →
 *   · status: cambia estado/fecha/notas vía embudo_marcar (vuelve a validar rol).
 *   · from-message: «pasar a prospecto» — crea el lead desde una consulta
 *     del buzón (idempotente por teléfono, source 'manual').
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "ORIGIN" }, 403);
  const gate = await requireStaff();
  if (gate.error) return gate.error;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);

  const parsed = actionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return reply({ error: "INVALID" }, 422);

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);
  const d = parsed.data;

  try {
    if (d.action === "status") {
      const { error } = await db.rpc("embudo_marcar", {
        p_id: d.id,
        p_status: d.status,
        p_next_follow_up: d.clearFollowUp ? null : (d.nextFollowUp ?? null),
        p_notes: d.notes ?? null,
        p_clear_follow_up: d.clearFollowUp ?? false,
      });
      if (error) {
        if (error.message?.includes("LEAD_NO_ENCONTRADO"))
          return reply({ error: "NOT_FOUND" }, 404);
        if (error.message?.includes("AUTH"))
          return reply({ error: "AUTH" }, 403);
        if (error.message?.includes("ESTADO_INVALIDO"))
          return reply({ error: "INVALID" }, 422);
        return reply({ error: "UNKNOWN" }, 500);
      }
      return reply({ ok: true });
    }

    if (d.action === "invite") {
      const { data: lead, error: leadError } = await db
        .from("embudo_leads")
        .select("id, full_name, phone, email, locale")
        .eq("id", d.id)
        .maybeSingle();
      if (leadError) return reply({ error: "UNKNOWN" }, 500);
      if (!lead) return reply({ error: "NOT_FOUND" }, 404);

      const email = String(lead.email ?? "").trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return reply({ error: "EMAIL_MISSING" }, 422);
      }

      const limit = await checkRateLimit({
        scope: "admin_lead_invite",
        raw: email,
        rule: ADMIN_INVITE_RULE,
        client: db,
      });
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "RATE_LIMIT", retryAfterSeconds: limit.retryAfterSeconds },
          { status: 429, headers: rateLimitHeaders(limit.retryAfterSeconds) },
        );
      }

      const result = await inviteLeadByEmail({
        leadId: String(lead.id),
        email,
        fullName: String(lead.full_name ?? ""),
        phone: String(lead.phone ?? ""),
        locale: lead.locale === "en" ? "en" : "es",
        force: true,
      });

      if (result.status === "invited") {
        return reply({ ok: true, status: "invited" });
      }
      if (result.status === "already_registered") {
        return reply({ error: "ALREADY_REGISTERED" }, 409);
      }
      if (result.status === "rate_limited") {
        return reply({ error: "RATE_LIMIT" }, 429);
      }
      if (result.status === "unconfigured") {
        return reply({ error: "INVITE_UNCONFIGURED" }, 503);
      }
      return reply({ error: "INVITE_FAILED" }, 502);
    }

    // from-message → prospecto
    const { data: message, error: messageError } = await db
      .from("messages")
      .select("name, phone, email, subject, locale")
      .eq("id", d.messageId)
      .maybeSingle();
    if (messageError) return reply({ error: "UNKNOWN" }, 500);
    if (!message) return reply({ error: "NOT_FOUND" }, 404);

    const phone = String(message.phone ?? "").replace(/\D/g, "");
    if (phone.length < 6) return reply({ error: "PHONE_MISSING" }, 422);

    const messageEmail =
      typeof message.email === "string" && message.email.trim().length > 0
        ? message.email.trim().toLowerCase()
        : null;

    const { error } = await db.rpc("embudo_guardar_lead", {
      p_full_name: message.name,
      p_phone: phone,
      p_email: messageEmail,
      p_source: "manual",
      p_interest: message.subject || null,
      p_locale: message.locale === "en" ? "en" : "es",
    });
    if (error) {
      if (error.message?.includes("RATE_LIMIT"))
        return reply({ error: "RATE_LIMIT" }, 429);
      if (error.message?.includes("CONTACTO_INVALIDO"))
        return reply({ error: "INVALID" }, 422);
      return reply({ error: "UNKNOWN" }, 500);
    }
    return reply({ ok: true });
  } catch {
    return reply({ error: "UNAVAILABLE" }, 503);
  }
}
