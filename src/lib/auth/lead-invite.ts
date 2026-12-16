import "server-only";

import { getSiteUrl } from "@/config/site";
import { authLocale } from "@/lib/auth/redirects";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export type LeadInviteStatus =
  | "invited"
  | "already_invited"
  | "already_registered"
  | "rate_limited"
  | "unconfigured"
  | "error";

export interface InviteLeadInput {
  leadId?: string | null;
  email: string;
  fullName: string;
  phone?: string | null;
  locale?: string | null;
  /** Si es false (flujo público), no reenvía cuando el lead ya tiene `invited_at`. */
  force?: boolean;
}

function classifyInviteError(error: {
  code?: string;
  status?: number;
  message?: string;
}): "already_registered" | "rate_limited" | "error" {
  const code = String(error.code ?? "").toLowerCase();
  const message = String(error.message ?? "").toLowerCase();
  if (
    code === "email_exists" ||
    code === "user_already_exists" ||
    message.includes("already been registered") ||
    message.includes("already registered")
  ) {
    return "already_registered";
  }
  if (error.status === 429 || code.includes("rate_limit")) {
    return "rate_limited";
  }
  return "error";
}

/**
 * Envía una invitación de Supabase Auth para un prospecto del embudo y marca
 * `embudo_leads.invited_at` / `invited_user_id` cuando el envío tiene éxito.
 *
 * Nunca devuelve detalles del proveedor ni correos: quien llama decide si
 * oculta el resultado (formulario público) o lo muestra traducido (panel).
 */
export async function inviteLeadByEmail(
  input: InviteLeadInput,
): Promise<{ status: LeadInviteStatus }> {
  const admin = getSupabaseAdminClient();
  if (!admin) return { status: "unconfigured" };

  const email = input.email.trim().toLowerCase();
  if (!email || email.length > 180) return { status: "error" };

  const leadId =
    typeof input.leadId === "string" && input.leadId.trim().length > 0
      ? input.leadId.trim()
      : null;

  try {
    if (leadId && !input.force) {
      const { data: existing, error: lookupError } = await admin
        .from("embudo_leads")
        .select("invited_at")
        .eq("id", leadId)
        .maybeSingle();

      if (!lookupError && existing?.invited_at) {
        return { status: "already_invited" };
      }
    }

    const locale = authLocale(input.locale);
    const fullName = input.fullName.trim().slice(0, 120);
    const phone = String(input.phone ?? "").replace(/\D/g, "").slice(0, 20) || null;
    const redirectTo = `${getSiteUrl()}/${locale}/recuperar/actualizar`;

    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: {
        full_name: fullName,
        ...(phone ? { phone } : {}),
        locale,
      },
    });

    if (error) {
      const status = classifyInviteError(error);
      if (status === "error") {
        console.warn("[lead-invite] Supabase rechazó la invitación", {
          status: error.status ?? null,
          code: error.code ?? "UNKNOWN",
        });
      }
      return { status };
    }

    if (leadId) {
      const { error: updateError } = await admin
        .from("embudo_leads")
        .update({
          invited_at: new Date().toISOString(),
          invited_user_id: data.user?.id ?? null,
        })
        .eq("id", leadId);

      if (updateError) {
        console.warn("[lead-invite] No se pudo marcar invited_at", {
          code: updateError.code ?? "UNKNOWN",
        });
      }
    }

    return { status: "invited" };
  } catch {
    console.warn("[lead-invite] Error inesperado al invitar prospecto");
    return { status: "error" };
  }
}
