/**
 * Configuración del asistente ARM — SÓLO admin (superadmin incluido).
 *
 * GET  → canales, base de conocimiento y ajustes actuales.
 * POST → encender/apagar el canal interno, guardar/borrar conocimiento y
 *        ajustes.
 *
 * El trainer y la caja reciben 403 acá (la bandeja sí es de staff): la
 * regla «configuración = admin» vive en la API y en los RPCs (is_admin).
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/queries";
import { isAdminRole } from "@/lib/auth/current-user";
import { sameOrigin } from "@/lib/security/same-origin";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

const knowledgeSchema = z.object({
  id: z.string().uuid().nullish(),
  locale: z.enum(["es", "en"]),
  question: z.string().trim().min(2).max(200),
  keywords: z.string().trim().max(400),
  answer: z.string().trim().min(2).max(2000),
  enabled: z.boolean().optional(),
  sort: z.number().int().min(0).max(999).optional(),
});

const settingsSchema = z.object({
  assistant_name: z.string().trim().min(1).max(60),
  welcome_es: z.string().trim().min(1).max(500),
  welcome_en: z.string().trim().min(1).max(500),
  fallback_es: z.string().trim().min(1).max(500),
  fallback_en: z.string().trim().min(1).max(500),
  hours_es: z.string().trim().min(1).max(500),
  hours_en: z.string().trim().min(1).max(500),
});

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("channel"),
    /** Sólo el canal interno es configurable hoy; los demás son a futuro. */
    key: z.literal("interno"),
    enabled: z.boolean(),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({ action: z.literal("save-knowledge"), item: knowledgeSchema }),
  z.object({ action: z.literal("delete-knowledge"), id: z.string().uuid() }),
  z.object({ action: z.literal("settings"), settings: settingsSchema }),
]);

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: reply({ error: "AUTH" }, 401) };
  if (!isAdminRole(user.role)) return { error: reply({ error: "AUTH" }, 403) };
  return { user };
}

export async function GET() {
  const gate = await requireAdmin();
  if (gate.error) return gate.error;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);

  try {
    const [canales, conocimiento, ajustes] = await Promise.all([
      db
        .from("arm_channels")
        .select("channel, enabled, note, updated_at")
        .order("channel"),
      db
        .from("arm_knowledge")
        .select(
          "id, locale, question, keywords, answer, enabled, sort, updated_at",
        )
        .order("locale")
        .order("sort"),
      db.from("arm_settings").select("*").maybeSingle(),
    ]);
    if (canales.error || conocimiento.error || ajustes.error) {
      return reply({ error: "UNKNOWN" }, 500);
    }
    return reply({
      channels: canales.data ?? [],
      knowledge: conocimiento.data ?? [],
      settings: ajustes.data ?? null,
    });
  } catch (e) {
    console.error("ARM config GET error", e);
    return reply({ error: "UNKNOWN" }, 500);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "ORIGIN" }, 403);
  const gate = await requireAdmin();
  if (gate.error) return gate.error;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "INVALID" }, 422);

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);
  const d = parsed.data;

  try {
    if (d.action === "channel") {
      // `arm_set_channel(p_enabled, p_note)` sólo toca el canal interno.
      const { error } = await db.rpc("arm_set_channel", {
        p_enabled: d.enabled,
        p_note: d.note ?? "",
      });
      if (error) return mapError(error.message, reply);
      return reply({ ok: true });
    }

    if (d.action === "save-knowledge") {
      const { data, error } = await db.rpc("arm_save_knowledge", {
        p_id: d.item.id ?? null,
        p_locale: d.item.locale,
        p_question: d.item.question,
        p_keywords: d.item.keywords,
        p_answer: d.item.answer,
        p_enabled: d.item.enabled ?? true,
        p_sort: d.item.sort ?? 0,
      });
      if (error) return mapError(error.message, reply);
      return reply({ ok: true, id: data });
    }

    if (d.action === "delete-knowledge") {
      const { error } = await db.rpc("arm_delete_knowledge", { p_id: d.id });
      if (error) return mapError(error.message, reply);
      return reply({ ok: true });
    }

    const { error } = await db.rpc("arm_save_settings", {
      p_assistant_name: d.settings.assistant_name,
      p_welcome_es: d.settings.welcome_es,
      p_welcome_en: d.settings.welcome_en,
      p_fallback_es: d.settings.fallback_es,
      p_fallback_en: d.settings.fallback_en,
      p_hours_es: d.settings.hours_es,
      p_hours_en: d.settings.hours_en,
    });
    if (error) return mapError(error.message, reply);
    return reply({ ok: true });
  } catch (e) {
    console.error("ARM config POST error", e);
    return reply({ error: "UNKNOWN" }, 500);
  }
}

function mapError(
  code: string,
  reply: (body: unknown, status?: number) => NextResponse,
) {
  if (code.includes("AUTH")) return reply({ error: "AUTH" }, 403);
  if (code.includes("CONOCIMIENTO")) return reply({ error: "INVALID" }, 422);
  return reply({ error: "UNKNOWN" }, 500);
}
