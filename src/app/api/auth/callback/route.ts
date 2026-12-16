import { NextResponse } from "next/server";
import { authLocale } from "@/lib/auth/redirects";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{16,4096}$/;

/**
 * Callback SSR de Supabase Auth:
 *  - PKCE (`code` + `flow=signup|recovery`): código de un uso unido al verificador del navegador.
 *  - Invitación (`token_hash` + `type=invite`): iniciada en servidor sin verificador PKCE;
 *    verifica el token de un uso y envía al socio a crear su contraseña.
 */
export async function GET(request: Request) {
  if (!isSupabaseConfigured) return NextResponse.json({ error: "CONFIGURATION_UNAVAILABLE" }, { status: 503, headers });
  const url = new URL(request.url);
  const locale = authLocale(url.searchParams.get("locale"));
  const hasCode = url.searchParams.has("code");
  const hasTokenHash = url.searchParams.has("token_hash");
  const flow = url.searchParams.get("flow");
  const otpType = url.searchParams.get("type");
  const failure =
    flow === "recovery" || hasTokenHash || otpType === "invite"
      ? `/${locale}/recuperar?error=link`
      : `/${locale}/ingresar?error=link`;
  const redirect = (path: string) => new NextResponse(null, {
    status: 303, headers: { ...headers, Location: path }, // Relativo: no confiar en Host/X-Forwarded-Host.
  });

  if (
    url.searchParams.has("error") ||
    url.searchParams.getAll("locale").length > 1 ||
    (hasCode && hasTokenHash) ||
    (!hasCode && !hasTokenHash)
  ) {
    return redirect(failure);
  }

  if (hasTokenHash) {
    const tokenHash = url.searchParams.get("token_hash") ?? "";
    if (
      url.searchParams.getAll("token_hash").length !== 1 ||
      url.searchParams.getAll("type").length !== 1 ||
      otpType !== "invite" ||
      !TOKEN_HASH_RE.test(tokenHash)
    ) {
      return redirect(failure);
    }
    try {
      const client = await getSupabaseServerClient();
      if (!client) return redirect(failure);
      const otp = await client.auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
      if (otp.error || !otp.data.session) return redirect(failure);
      const verified = await client.auth.getUser();
      if (verified.error || !verified.data.user || verified.data.user.id !== otp.data.session.user.id) {
        return redirect(failure);
      }
      return redirect(`/${locale}/recuperar/actualizar`);
    } catch { return redirect(failure); }
  }

  const code = url.searchParams.get("code");
  if (!code || code.length > 4096 ||
      url.searchParams.getAll("code").length !== 1 ||
      url.searchParams.getAll("flow").length !== 1 ||
      !["signup", "recovery"].includes(flow ?? "")) return redirect(failure);
  try {
    const client = await getSupabaseServerClient();
    if (!client) return redirect(failure);
    const exchanged = await client.auth.exchangeCodeForSession(code);
    if (exchanged.error || !exchanged.data.session) return redirect(failure);
    const verified = await client.auth.getUser();
    if (verified.error || !verified.data.user || verified.data.user.id !== exchanged.data.session.user.id) return redirect(failure);
    // flow sólo selecciona pantalla; NO concede permisos ni prueba por sí solo tipo de email.
    return redirect(flow === "recovery" ? `/${locale}/recuperar/actualizar` : `/${locale}/mi-cuenta`);
  } catch { return redirect(failure); }
}
