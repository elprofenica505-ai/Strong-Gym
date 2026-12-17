import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/security/same-origin";
import { checkRateLimit, rateLimited, type RateRule } from "@/lib/security/rate-limit";
import { captureBusinessFailure } from "@/lib/monitoring/business-failure";
import { notifyCajaOrderNew } from "@/lib/alerts/dispatch";

export const dynamic = "force-dynamic";

/** El carrito envía sólo ids y cantidades; el precio/stock se recalculan
 *  en la base (`embudo_crear_orden`). El navegador nunca decide precio. */
const schema = z.object({
  /** Plan/membresía opcional (subscripción). Permite plan solo, productos
   *  solo, o plan+productos en una misma orden. */
  plan_id: z.string().trim().min(1).max(80).optional().nullable(),
  items: z
    .array(
      z.object({
        product_id: z.string().min(1).max(80),
        qty: z.number().int().min(1).max(10),
      }),
    )
    .optional()
    .default([]),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(40),
  email: z.string().trim().email().max(200).optional().nullable(),
  /** Método de pago opcional: la RPC `embudo_crear_orden` elige el
   *  método NIO activo disponible si no se envía o no es válido. */
  pay_method: z.string().trim().min(1).max(60).optional().nullable(),
  /** Origen de la orden: 'whatsapp' (checkout) o 'web'. */
  source: z.string().trim().min(1).max(40).optional().nullable(),
  _hp: z.string().optional(),
});

const CHECKOUT_RULE: RateRule = { limit: 8, windowMs: 60_000 };
const EXPECTED_ORDER_CODES = new Set([
  "PAYLOAD_INVALID",
  "NOMBRE_INVALIDO",
  "TELEFONO_INVALIDO",
  "PLAN_NO_DISPONIBLE",
  "STOCK_INSUFICIENTE",
  "ORDEN_VACIA",
  "SIN_METODO_PAGO",
]);

function clientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return request.headers.get("cf-connecting-ip") ?? "anonimo";
}

/** POST /api/checkout → crea la orden por RPC (precio/stock server-side). */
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
    return NextResponse.json({ error: "INVALID" }, { status: 422 });
  }
  // Honeypot: un campo que el navegador no llena; si viene lleno, es bot.
  if (parsed.data._hp) {
    return NextResponse.json({ error: "INVALID" }, { status: 400 });
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json({ error: "DEMO" }, { status: 503 });
  }

  const ip = clientIp(request);
  const supabase = await getSupabaseServerClient();
  const decision = await checkRateLimit({
    scope: "checkout",
    raw: ip,
    rule: CHECKOUT_RULE,
    client: supabase,
  });
  if (!decision.allowed) return rateLimited(decision.retryAfterSeconds);

  const { data, error } = await supabase!.rpc("embudo_crear_orden", {
    p_payload: {
      plan_id: parsed.data.plan_id ?? null,
      full_name: parsed.data.full_name,
      phone: parsed.data.phone,
      email: parsed.data.email ?? null,
      pay_method: parsed.data.pay_method ?? null,
      source: parsed.data.source ?? "whatsapp",
      items: parsed.data.items.map((item) => ({
        product_id: item.product_id,
        qty: item.qty,
      })),
    },
  });

  if (error) {
    // La RPC lanza con códigos claros: ORDEN_VACIA, PLAN_NO_DISPONIBLE,
    // SIN_METODO_PAGO, TELEFONO_INVALIDO, etc. Se devuelve el código, no
    // el mensaje interno.
    const code = String(error.message ?? "ERROR").split(" ").pop() ?? "ERROR";
    if (!EXPECTED_ORDER_CODES.has(code)) {
      captureBusinessFailure("checkout", "create_order", "unexpected_rpc_failure");
    }
    return NextResponse.json({ error: code }, { status: 400 });
  }

  const created = data as {
    public_id?: string;
    total?: number;
    plan_name?: string | null;
    instrucciones?: string;
  } | null;

  await notifyCajaOrderNew({
    publicId: created?.public_id ?? null,
    fullName: parsed.data.full_name,
    phone: parsed.data.phone,
    totalNio: Number(created?.total ?? 0),
    planName: created?.plan_name ?? null,
    itemCount: parsed.data.items.reduce((sum, item) => sum + item.qty, 0),
  });

  return NextResponse.json({
    data: {
      public_id: created?.public_id,
      total: Number(created?.total ?? 0),
      instrucciones: created?.instrucciones ?? null,
      estado: "pendiente",
    },
  });
}

/** GET /api/checkout?public_id=... → estado inocuo de la propia orden. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "ORIGIN" }, { status: 403 });

  const publicId = new URL(request.url).searchParams.get("public_id");
  if (!publicId || publicId.length < 4 || publicId.length > 40) {
    return NextResponse.json({ error: "REFERENCIA_INVALIDA" }, { status: 422 });
  }

  if (!isSupabaseConfigured) return NextResponse.json({ error: "DEMO" }, { status: 503 });

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase!.rpc("embudo_estado_orden", {
    p_public_id: publicId,
  });

  if (error) {
    const code = String(error.message ?? "ERROR").split(" ").pop() ?? "ERROR";
    return NextResponse.json({ error: code }, { status: 404 });
  }

  return NextResponse.json({
    data: {
      public_id: (data as { public_id?: string })?.public_id,
      status: (data as { status?: string })?.status,
    },
  });
}
