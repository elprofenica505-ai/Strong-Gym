import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/security/same-origin";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const reportSchema = z
  .object({
    category: z.enum(["sistema", "cobros", "reservas", "clientes", "inventario", "otro"]),
    title: z.string().trim().min(4).max(140),
    description: z.string().trim().min(10).max(3000),
    priority: z.enum(["baja", "normal", "alta", "urgente"]),
  })
  .strict();

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

async function adminGate() {
  const user = await getCurrentUser();
  if (!user) return { response: reply({ error: "AUTH" }, 401) };
  if (!isAdminRole(user.role) || user.mfa !== "ok") {
    return { response: reply({ error: "AUTH" }, 403) };
  }
  return { user };
}

export async function GET() {
  const gate = await adminGate();
  if ("response" in gate) return gate.response;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);
  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);
  const { data, error } = await db
    .from("internal_reports")
    .select("id, created_by, category, title, description, priority, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return reply({ error: "UNKNOWN" }, 500);
  return reply({ reports: data ?? [] });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "ORIGIN" }, 403);
  const gate = await adminGate();
  if ("response" in gate) return gate.response;
  if (!isSupabaseConfigured) return reply({ error: "SETUP_REQUIRED" }, 503);
  const parsed = reportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "INVALID" }, 422);
  const db = await getSupabaseServerClient();
  if (!db) return reply({ error: "UNAVAILABLE" }, 503);
  const { data, error } = await db
    .from("internal_reports")
    .insert({ ...parsed.data, created_by: gate.user.id })
    .select("id, created_by, category, title, description, priority, created_at")
    .single();
  if (error) return reply({ error: "UNKNOWN" }, 500);
  return reply({ report: data }, 201);
}
