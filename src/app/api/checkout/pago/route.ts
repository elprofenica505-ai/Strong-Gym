import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/security/same-origin";
import { checkRateLimit, rateLimited, type RateRule } from "@/lib/security/rate-limit";
import { notifyCajaOrderPaymentReported } from "@/lib/alerts/dispatch";

export const dynamic = "force-dynamic";

const schema = z.object({
  public_id: z.string().trim().min(4).max(40),
  reference: z.string().trim().min(4).max(120),
  _hp: z.string().optional(),
});

const PAGO_RULE: RateRule = { limit: 8, windowMs: 60_000 };

function clientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return request.headers.get("cf-connecting-ip") ?? "anonimo";
}

/**
 * POST /api/checkout/pago → informa la referencia de pago y pasa la orden
 * a "por_verificar". NO confirma el cobro: la confirmación es desde el
 * panel (`embudo_confirmar_orden`), siempre por personal.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "ORIGIN" }, { status: 403 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID" }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    // Referencia demasiado corta o pública inválida.
    return NextResponse.json({ error: "REFERENCIA_INVALIDA" }, { status: 422 });
  }
  if (parsed.data._hp) {
    return NextResponse.json({ error: "INVALID" }, { status: 400 });
  }

  if (!isSupabaseConfigured) return NextResponse.json({ error: "DEMO" }, { status: 503 });

  const ip = clientIp(request);
  const supabase = await getSupabaseServerClient();
  const decision = await checkRateLimit({
    scope: "checkout_pago",
    raw: ip,
    rule: PAGO_RULE,
    client: supabase,
  });
  if (!decision.allowed) return rateLimited(decision.retryAfterSeconds);

  const { data, error } = await supabase!.rpc("embudo_informar_pago", {
    p_public_id: parsed.data.public_id,
    p_reference: parsed.data.reference,
  });

  if (error) {
    const code = String(error.message ?? "ERROR").split(" ").pop() ?? "ERROR";
    return NextResponse.json({ error: code }, { status: 400 });
  }

  const reported = data as { public_id?: string; status?: string } | null;
  await notifyCajaOrderPaymentReported({
    publicId: reported?.public_id ?? parsed.data.public_id,
    reference: parsed.data.reference,
  });

  return NextResponse.json({
    data: {
      public_id: reported?.public_id,
      status: reported?.status,
    },
  });
}
