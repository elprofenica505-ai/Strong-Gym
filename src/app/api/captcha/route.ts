import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, rateLimited, WRITE_RULES } from "@/lib/security/rate-limit";
import { sameOrigin } from "@/lib/security/same-origin";
import {
  clientIpFromRequest,
  verifyTurnstileToken,
} from "@/lib/security/turnstile";

export const dynamic = "force-dynamic";

/**
 * API pública de validación de captcha (SEG-08).
 *
 * El widget de Turnstile en el navegador produce un `token`. El cliente lo
 * manda aquí ANTES de registrarse/loguearse/enviar un formulario público, y
 * esta ruta verifica el token server-side con la clave secreta de Cloudflare.
 * Así un token fabricado o reutilizado no pasa.
 *
 * Sólo acepta POST de la misma origin (anti-CSRF). No guarda nada.
 */

const schema = z.object({
  token: z.string().min(1, "token").max(4096, "token"),
});

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      return NextResponse.json({ error: "ORIGIN" }, { status: 403 });
    }

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "INVALID" }, { status: 400 });
    }

    const ip = clientIpFromRequest(request);
    const limit = await checkRateLimit({
      scope: "captcha",
      raw: ip ?? "unknown",
      rule: WRITE_RULES.booking,
    });
    if (!limit.allowed) {
      return rateLimited(limit.retryAfterSeconds);
    }

    const result = await verifyTurnstileToken(parsed.data.token, ip);

    if (result.skipped) {
      // Sin clave secreta: no podemos verificar. No exponemos detalles internos de configuración.
      return NextResponse.json({ ok: true, skipped: true });
    }

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? "invalid" },
        { status: 403 },
      );
    }

    return NextResponse.json({ ok: true, skipped: false });
  } catch {
    return NextResponse.json({ error: "CAPTCHA_INDISPONIBLE" }, { status: 503 });
  }
}
