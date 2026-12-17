import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canManageFinance,
  isAdminRole,
} from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { sameOrigin } from "@/lib/security/same-origin";
import { DEMO_MODE, isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  OPERATIONAL_ALERT_KINDS,
  safePanelTargetPath,
  type OperationalAlertItem,
  type OperationalAlertKind,
} from "@/lib/alerts/types";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const KIND_SET = new Set<string>(OPERATIONAL_ALERT_KINDS);
const PENDING_SETUP_CODES = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);

const reviewSchema = z.object({
  id: z.string().uuid(),
});

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

interface AlertRow {
  id: string;
  kind: string;
  title: string;
  summary: string | null;
  actor_label: string | null;
  contact_hint: string | null;
  amount_nio: number | string | null;
  target_path: string;
  created_at: string;
  reviewed_at?: string | null;
  reviewed_by_name?: string | null;
  response_seconds?: number | null;
  escalation_count?: number | null;
  last_escalated_at?: string | null;
}

function serializeAlert(row: AlertRow, includeAudit: boolean): OperationalAlertItem | null {
  if (!KIND_SET.has(row.kind)) return null;
  const amountNum =
    row.amount_nio === null || row.amount_nio === undefined
      ? null
      : Number(row.amount_nio);
  const base: OperationalAlertItem = {
    id: row.id,
    kind: row.kind as OperationalAlertKind,
    title: row.title,
    summary: row.summary ?? "",
    actorLabel: row.actor_label ?? null,
    contactHint: row.contact_hint ?? null,
    amountNio: amountNum !== null && Number.isFinite(amountNum) ? amountNum : null,
    targetPath: safePanelTargetPath(row.target_path),
    createdAt: row.created_at,
  };
  if (includeAudit) {
    base.reviewedAt = row.reviewed_at ?? null;
    base.reviewedByName = row.reviewed_by_name ?? null;
    base.responseSeconds =
      typeof row.response_seconds === "number" ? row.response_seconds : null;
    base.escalationCount =
      typeof row.escalation_count === "number" ? row.escalation_count : 0;
    base.lastEscalatedAt = row.last_escalated_at ?? null;
  }
  return base;
}

/**
 * GET /api/panel/alerts
 * Devuelve alertas operativas online pendientes para Caja/Admin con 2FA.
 * - Entrenadores, socios, anónimos y sesiones sin 2FA reciben 403.
 * - Para Cajero NUNCA se incluyen `escalationCount`, `lastEscalatedAt` ni
 *   alertas revisadas por otros turnos (reforzado también por RLS).
 * - Admin/superadmin puede pasar `?include=recent` para ver las últimas 20
 *   alertas revisadas con tiempos de respuesta y responsable.
 */
export async function GET(request: Request) {
  if (DEMO_MODE) return reply({ alerts: [], mode: "demo" });
  if (!isSupabaseConfigured) return reply({ alerts: [], pendingSetup: true });

  const user = await getCurrentUser();
  if (!user || !canManageFinance(user)) {
    return reply({ error: "AUTH" }, 403);
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return reply({ error: "UNAVAILABLE" }, 503);

  const admin = isAdminRole(user.role);
  const includeRecent =
    admin && new URL(request.url).searchParams.get("include") === "recent";

  const columns = admin
    ? "id, kind, title, summary, actor_label, contact_hint, amount_nio, target_path, created_at, reviewed_at, reviewed_by_name, response_seconds, escalation_count, last_escalated_at"
    : "id, kind, title, summary, actor_label, contact_hint, amount_nio, target_path, created_at";

  const { data, error } = await supabase
    .from("operational_alerts")
    .select(columns)
    .is("reviewed_at", null)
    .order("created_at", { ascending: true })
    .limit(50);

  if (error) {
    if (PENDING_SETUP_CODES.has(error.code ?? "")) {
      return reply({ alerts: [], pendingSetup: true });
    }
    console.warn("[panel/alerts] error al leer pendientes", { code: error.code });
    return reply({ error: "UNAVAILABLE" }, 503);
  }

  const alerts = ((data ?? []) as unknown as AlertRow[])
    .map((row) => serializeAlert(row, admin))
    .filter((item): item is OperationalAlertItem => item !== null);

  if (!includeRecent) {
    return reply({ alerts, serverTime: new Date().toISOString() });
  }

  const { data: recentData, error: recentError } = await supabase
    .from("operational_alerts")
    .select(columns)
    .not("reviewed_at", "is", null)
    .order("reviewed_at", { ascending: false })
    .limit(20);

  if (recentError) {
    return reply({ alerts, recent: [], serverTime: new Date().toISOString() });
  }

  const recent = ((recentData ?? []) as unknown as AlertRow[])
    .map((row) => serializeAlert(row, true))
    .filter((item): item is OperationalAlertItem => item !== null);

  return reply({ alerts, recent, serverTime: new Date().toISOString() });
}

/**
 * PATCH /api/panel/alerts  { id }
 * Marca una alerta operativa como «Revisado» en Postgres (registra quién y
 * tiempo de respuesta en segundos).
 */
export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "ORIGIN" }, 403);
  if (DEMO_MODE) return reply({ error: "DEMO" }, 503);
  if (!isSupabaseConfigured) return reply({ error: "UNAVAILABLE" }, 503);

  const user = await getCurrentUser();
  if (!user || !canManageFinance(user)) {
    return reply({ error: "AUTH" }, 403);
  }

  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return reply({ error: "INVALID_ID" }, 422);
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return reply({ error: "UNAVAILABLE" }, 503);

  const { data, error } = await supabase.rpc("operational_alert_review", {
    p_id: parsed.data.id,
  });

  if (error) {
    if (PENDING_SETUP_CODES.has(error.code ?? "")) {
      return reply({ error: "SETUP_REQUIRED" }, 503);
    }
    const msg = error.message ?? "";
    if (msg.includes("NOT_FOUND")) return reply({ error: "NOT_FOUND" }, 404);
    if (msg.includes("AUTH")) return reply({ error: "AUTH" }, 403);
    console.warn("[panel/alerts] error al marcar revisado", { code: error.code });
    return reply({ error: "UNAVAILABLE" }, 503);
  }

  const row = (data ?? {}) as {
    id?: string;
    already?: boolean;
    reviewed_at?: string;
    reviewed_by_name?: string | null;
    response_seconds?: number;
  };
  const admin = isAdminRole(user.role);

  return reply({
    ok: true,
    id: row.id ?? parsed.data.id,
    already: Boolean(row.already),
    reviewedAt: row.reviewed_at ?? null,
    responseSeconds:
      typeof row.response_seconds === "number" ? row.response_seconds : null,
    ...(admin ? { reviewedByName: row.reviewed_by_name ?? null } : {}),
  });
}
