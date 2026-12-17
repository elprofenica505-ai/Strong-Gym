import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildEscalationDigestLines,
  isOwnerTelegramConfigured,
  sendOwnerTelegram,
} from "./owner-telegram";
import {
  alertKindLabel,
  formatNioAlert,
  OWNER_ESCALATION_INTERVAL_MS,
  type OperationalAlertKind,
} from "./types";

const NO_STORE = { "Cache-Control": "no-store" };
const MIN_SECRET_LENGTH = 16;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Valida `Authorization: Bearer <CRON_SECRET>` en tiempo constante.
 * Nunca acepta el secreto por query string (las URLs se registran en logs).
 */
export function verifyCronAuth(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): "ok" | "unconfigured" | "unauthorized" {
  const secret = env.CRON_SECRET?.trim() ?? "";
  if (secret.length < MIN_SECRET_LENGTH) return "unconfigured";

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return "unauthorized";
  const token = header.slice("Bearer ".length).trim();
  if (!token) return "unauthorized";
  return constantTimeMatch(token, secret) ? "ok" : "unauthorized";
}

interface DueAlertRow {
  id: string;
  kind: OperationalAlertKind;
  title: string;
  actor_label: string | null;
  amount_nio: number | string | null;
  created_at: string;
  last_escalated_at: string | null;
  escalation_count: number;
}

async function defaultAdminClient(): Promise<SupabaseClient | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return null;
  try {
    const mod = await import("@/lib/supabase/admin");
    return mod.getSupabaseAdminClient();
  } catch {
    return null;
  }
}

export async function runAlertsEscalation(
  request: Request,
  deps?: {
    env?: Record<string, string | undefined>;
    nowMs?: number;
    adminClient?: SupabaseClient | null;
    sendTelegram?: typeof sendOwnerTelegram;
  },
): Promise<Response> {
  const env = deps?.env ?? process.env;
  const auth = verifyCronAuth(request, env);
  if (auth === "unconfigured") return reply({ error: "UNCONFIGURED" }, 503);
  if (auth === "unauthorized") return reply({ error: "UNAUTHORIZED" }, 401);

  if (!isOwnerTelegramConfigured(env)) {
    return reply({ error: "TELEGRAM_UNCONFIGURED" }, 503);
  }

  const admin =
    deps && "adminClient" in deps ? deps.adminClient : await defaultAdminClient();
  if (!admin) return reply({ error: "DB_UNCONFIGURED" }, 503);

  const nowMs = deps?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - OWNER_ESCALATION_INTERVAL_MS).toISOString();

  const { data, error } = await admin
    .from("operational_alerts")
    .select(
      "id, kind, title, actor_label, amount_nio, created_at, last_escalated_at, escalation_count",
    )
    .eq("audience", "caja")
    .is("reviewed_at", null)
    .lte("created_at", cutoffIso)
    .or(`last_escalated_at.is.null,last_escalated_at.lte.${cutoffIso}`)
    .order("created_at", { ascending: true })
    .limit(20);

  if (error) {
    console.warn("[cron/alerts-escalate] fallo al consultar pendientes", {
      code: error.code,
    });
    return reply({ error: "DB_ERROR" }, 500);
  }

  const due = (data ?? []) as DueAlertRow[];
  if (due.length === 0) {
    return reply({ ok: true, checked: 0, escalated: 0 });
  }

  // Bloqueo optimista: reclamamos cada alerta antes de enviar a Telegram para
  // evitar mensajes duplicados si dos invocaciones de cron se solapan.
  const claimed: DueAlertRow[] = [];
  for (const row of due) {
    const nextCount = (row.escalation_count ?? 0) + 1;
    const { data: updated, error: updateError } = await admin
      .from("operational_alerts")
      .update({
        last_escalated_at: nowIso,
        escalation_count: nextCount,
      })
      .eq("id", row.id)
      .is("reviewed_at", null)
      .eq("escalation_count", row.escalation_count ?? 0)
      .select("id")
      .maybeSingle();

    if (!updateError && updated?.id) {
      claimed.push(row);
    }
  }

  if (claimed.length === 0) {
    return reply({ ok: true, checked: due.length, escalated: 0 });
  }

  const entries = claimed.map((row) => {
    const createdMs = Date.parse(row.created_at);
    const elapsedMinutes = Number.isFinite(createdMs)
      ? Math.max(10, Math.floor((nowMs - createdMs) / 60_000))
      : 10;
    const amountNum =
      row.amount_nio === null || row.amount_nio === undefined
        ? null
        : Number(row.amount_nio);
    return {
      kindLabel: alertKindLabel(row.kind, "es"),
      title: row.title,
      actorLabel: row.actor_label,
      amountLabel:
        amountNum !== null && Number.isFinite(amountNum)
          ? formatNioAlert(amountNum)
          : null,
      elapsedMinutes,
      reminderNumber: (row.escalation_count ?? 0) + 1,
    };
  });

  const sendFn = deps?.sendTelegram ?? sendOwnerTelegram;
  const result = await sendFn("alertas", buildEscalationDigestLines(entries), {
    env,
  });

  if (!result.sent) {
    // Revertimos el reclamo para reintentar en la siguiente ejecución del cron.
    await Promise.all(
      claimed.map((row) =>
        admin
          .from("operational_alerts")
          .update({
            last_escalated_at: row.last_escalated_at,
            escalation_count: row.escalation_count,
          })
          .eq("id", row.id)
          .eq("escalation_count", (row.escalation_count ?? 0) + 1),
      ),
    );
    return reply({ error: "TELEGRAM_FAILED", status: result.status ?? null }, 502);
  }

  return reply({ ok: true, checked: due.length, escalated: claimed.length });
}
