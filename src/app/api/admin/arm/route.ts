/**
 * Bandeja del asistente ARM (admin / caja / superadmin).
 *
 * GET  → lista de hilos (o mensajes de un hilo, `?id=`, marcándolo leído).
 * POST → responder manual, cerrar/reabrir el hilo (todo vía RPCs de 00101,
 *        que validan `crm_is_staff()` en base: el trainer no entra).
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/queries";
import { canAccessPanel, isFinanceRole } from "@/lib/auth/current-user";
import { sameOrigin } from "@/lib/security/same-origin";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reply"),
    id: z.string().uuid(),
    text: z.string().trim().min(1).max(1000),
  }),
  z.object({ action: z.literal("close"), id: z.string().uuid() }),
  z.object({ action: z.literal("reopen"), id: z.string().uuid() }),
  z.object({ action: z.literal("read"), id: z.string().uuid() }),
]);

async function requireStaff() {
  const user = await getCurrentUser();
  if (!user) return { error: reply({ error: "AUTH" }, 401) };
  if (!canAccessPanel(user) || !isFinanceRole(user.role)) {
    return { error: reply({ error: "AUTH" }, 403) };
  }
  return { user };
}

export async function GET(request: Request) {
  const gate = await requireStaff();
  if (gate.error) return gate.error;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");

    if (id) {
      const { data: mensajes, error } = await db
        .from("arm_messages")
        .select("id, role, text, created_at")
        .eq("thread_id", id)
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) return reply({ error: "UNKNOWN" }, 500);

      const { data: hilo, error: hErr } = await db
        .from("arm_threads")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (hErr) return reply({ error: "UNKNOWN" }, 500);
      if (hilo) await db.rpc("arm_marcar_leida_staff", { p_thread_id: id });

      return reply({ thread: hilo ?? null, mensajes: mensajes ?? [] });
    }

    const { data: hilos, error } = await db
      .from("arm_threads")
      .select(
        "id, status, locale, staff_unread, visitor_unread, full_name, phone, email, lead_id, client_id, last_message, last_message_at, created_at",
      )
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) return reply({ error: "UNKNOWN" }, 500);
    return reply({ threads: hilos ?? [] });
  } catch (e) {
    console.error("ARM admin GET error", e);
    return reply({ error: "UNKNOWN" }, 500);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "ORIGIN" }, 403);
  const gate = await requireStaff();
  if (gate.error) return gate.error;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "INVALID" }, 422);

  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);
  const d = parsed.data;

  try {
    if (d.action === "reply") {
      const { error } = await db.rpc("arm_responder_staff", {
        p_thread_id: d.id,
        p_text: d.text,
      });
      if (error) return mapError(error.message, reply);
    } else if (d.action === "close" || d.action === "reopen") {
      // Un solo RPC con bandera: `arm_cerrar_hilo(id, abierto)`.
      const { error } = await db.rpc("arm_cerrar_hilo", {
        p_thread_id: d.id,
        p_abierto: d.action === "reopen",
      });
      if (error) return mapError(error.message, reply);
    } else {
      const { error } = await db.rpc("arm_marcar_leida_staff", {
        p_thread_id: d.id,
      });
      if (error) return mapError(error.message, reply);
    }
    return reply({ ok: true });
  } catch (e) {
    console.error("ARM admin POST error", e);
    return reply({ error: "UNKNOWN" }, 500);
  }
}

/** Traduce los códigos que tiran los RPCs de 00101 a respuestas HTTP. */
function mapError(
  code: string,
  reply: (body: unknown, status?: number) => NextResponse,
) {
  if (code.includes("AUTH")) return reply({ error: "AUTH" }, 403);
  if (code.includes("NO_ENCONTRADO")) return reply({ error: "NOT_FOUND" }, 404);
  if (code.includes("MENSAJE_INVALIDO")) return reply({ error: "INVALID" }, 422);
  return reply({ error: "UNKNOWN" }, 500);
}
