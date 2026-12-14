import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { clientIp, isHoneypotFilled } from "@/lib/antispam";
import { checkRateLimit, rateLimitHeaders, WRITE_RULES } from "@/lib/security/rate-limit";
import { sameOrigin } from "@/lib/security/same-origin";
import { verifyTurnstileToken } from "@/lib/security/turnstile";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().email().max(180),
  locale: z.enum(["es", "en"]).optional().default("es"),
  /** Campo trampa: si viene con texto, es un bot. */
  website: z.string().max(500).optional().nullable(),
  /** Token del captcha Turnstile (SEG-08). */
  turnstile_token: z.string().trim().min(1).max(4096).optional().nullable(),
});

/** POST /api/newsletter → suscribe un email a las novedades. */
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json({ error: "ORIGIN" }, { status: 403 });
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID" }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success)
    return NextResponse.json({ error: "INVALID" }, { status: 422 });

  if (isHoneypotFilled(parsed.data.website)) return NextResponse.json({ ok: true });

  // Captcha (SEG-08): verificar token server-side; si no está configurado
  // (skipped) se permite, para no bloquear cuando falta TURNSTILE_SECRET_KEY.
  if (parsed.data.turnstile_token) {
    const captcha = await verifyTurnstileToken(parsed.data.turnstile_token, clientIp(request));
    if (!captcha.ok) return NextResponse.json({ error: "CAPTCHA" }, { status: 403 });
  }

  const limit = await checkRateLimit({
    scope: "newsletter",
    raw: clientIp(request),
    rule: WRITE_RULES.publicForm,
  });
  if (!limit.allowed)
    return NextResponse.json(
      { error: "RATE_LIMIT", retryAfterSeconds: limit.retryAfterSeconds },
      { status: 429, headers: rateLimitHeaders(limit.retryAfterSeconds) },
    );

  if (!isSupabaseConfigured)
    return NextResponse.json(
      {
        error: "DEMO",
        message:
          "Esta acción requiere Supabase conectado; no se guardó información.",
      },
      { status: 503 },
    );

  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase)
      return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });

    // Si el email ya estaba, `upsert` evita el error de duplicado.
    const { error } = await supabase
      .from("subscribers")
      .upsert(
        { email: parsed.data.email, locale: parsed.data.locale },
        { onConflict: "email", ignoreDuplicates: true },
      );

    if (error) return NextResponse.json({ error: "UNKNOWN" }, { status: 500 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  }
}
