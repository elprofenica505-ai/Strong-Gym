import { NextResponse } from "next/server";
import { z } from "zod";
import { canManageFinance } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { sameOrigin } from "@/lib/security/same-origin";
import { checkRateLimit, rateLimited, WRITE_RULES } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  notifyOwnerPayment,
  resolveCajaOrderAlerts,
} from "@/lib/alerts/dispatch";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

const schema = z.object({
  orderId: z.string().uuid(),
});

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/**
 * POST /api/admin/orders/confirm  { orderId }
 * Confirma una orden online vía `embudo_confirmar_orden` y, cuando pasa de
 * pendiente/por_verificar a `pagada`, notifica al Telegram del dueño (Pagos)
 * y marca como revisadas las alertas pendientes de esa misma orden.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "ORIGIN" }, 403);
  if (!isSupabaseConfigured) return reply({ error: "DEMO" }, 503);

  const user = await getCurrentUser();
  if (!user || !canManageFinance(user)) {
    return reply({ error: "AUTH" }, 403);
  }

  const limit = await checkRateLimit({
    scope: "order-confirm",
    raw: user.id,
    rule: WRITE_RULES.finance,
  });
  if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "INVALID_ORDER_ID" }, 422);

  const supabase = await getSupabaseServerClient();
  if (!supabase) return reply({ error: "UNAVAILABLE" }, 503);

  // Leemos el estado previo para no duplicar notificación en reintentos
  // idempotentes de una orden que ya estaba `pagada`.
  const { data: before } = await supabase
    .from("embudo_orders")
    .select("public_id, full_name, total, currency, status, pay_method, plan_name")
    .eq("id", parsed.data.orderId)
    .maybeSingle();

  const { data, error } = await supabase.rpc("embudo_confirmar_orden", {
    p_order_id: parsed.data.orderId,
  });

  if (error) {
    const msg = error.message ?? "ERROR";
    const status = msg.includes("AUTH")
      ? 403
      : msg.includes("ORDEN_NO_ENCONTRADA")
        ? 404
        : 409;
    return reply({ error: msg, code: error.code ?? "" }, status);
  }

  const result = (data ?? {}) as { status?: string };
  const wasPaid = before?.status === "pagada";

  if (!wasPaid && result.status === "pagada" && before?.public_id) {
    const concept = before.plan_name
      ? `Pedido online ${before.public_id} · ${before.plan_name}`
      : `Pedido online ${before.public_id}`;
    await Promise.all([
      notifyOwnerPayment({
        heading: "Pedido online confirmado",
        amount: Number(before.total ?? 0),
        currency: before.currency || "NIO",
        method: before.pay_method || "online",
        concept,
        clientLabel: before.full_name || "Cliente online",
        actor: user,
      }),
      resolveCajaOrderAlerts({
        publicId: before.public_id,
        userId: user.id,
        userName: user.fullName || user.email || "Personal",
      }),
    ]);
  }

  return reply({ ok: true, data });
}
