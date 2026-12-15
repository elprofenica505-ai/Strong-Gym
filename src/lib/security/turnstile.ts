/**
 * Validación server-side del token de Cloudflare Turnstile (SEG-08).
 *
 * (No lleva `import "server-only"`: este módulo lo importan rutas de API de
 * servidor, y esa guarda rompía las pruebas de la ruta newsletter al cargar
 * el módulo en el entorno de test. `verifyTurnstileToken` solo se invoca
 * desde el servidor; nunca entra al cliente.)
 *
 * El widget de Turnstile se renderiza en el navegador y produce un `token`.
 * Esos tokens se pueden fabricar o reutilizar si no se verifican en el
 * servidor, así que **la única forma de que el captcha protecta de verdad es
 * verificarlo aquí**, con la clave secreta del sitio, antes de aceptar un
 * registro, login o envío público.
 *
 * - La clave secreta (`TURNSTILE_SECRET_KEY`) vive solo en el servidor y
 *   NUNCA en el cliente.
 * - Si la clave no está configurada, `verifyTurnstileToken` devuelve
 *   `{ ok: false, skipped: true }`: nada se bloquea por ausencia de config,
 *   pero tampoco se acepta un token sin verificar. El llamador decide si lo
 *   trata como "captcha no disponible" (permitir) o "no verificado" (bloquear).
 */

export interface TurnstileVerification {
  ok: boolean;
  /** true cuando no hay clave secreta configurada (no se pudo verificar). */
  skipped: boolean;
  /** Error si la llamada a Cloudflare falló (rede, respuesta rara). */
  error?: string;
}

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Valida un token de Turnstile. `remoteip` es opcional pero recommended:
 * ayuda a Cloudflare a evaluar el contexto. `expectedAction` opcional.
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteip?: string,
): Promise<TurnstileVerification> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();

  // Sin clave secreta: no podemos verificar. No aceptamos el token ni exponemos el nombre de la variable.
  if (!secret) {
    return { ok: false, skipped: true, error: "captcha no configurado" };
  }
  if (!token || typeof token !== "string" || token.length < 10) {
    return { ok: false, skipped: false, error: "token ausente o inválido" };
  }

  try {
    const body = new URLSearchParams();
    body.set("secret", secret);
    body.set("response", token);
    if (remoteip) body.set("remoteip", remoteip);

    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return { ok: false, skipped: false, error: `HTTP ${response.status}` };
    }
    const data = (await response.json().catch(() => null)) as
      | { success?: boolean; "error-codes"?: string[] }
      | null;
    if (!data || typeof data.success !== "boolean") {
      return { ok: false, skipped: false, error: "respuesta inválida" };
    }
    if (!data.success) {
      return {
        ok: false,
        skipped: false,
        error: (data["error-codes"] ?? []).join(",") || "token rechazado",
      };
    }
    return { ok: true, skipped: false };
  } catch (e) {
    return { ok: false, skipped: false, error: "error de red" };
  }
}

/** Helper para IP del cliente (misma fuente que el rate-limit). */
export function clientIpFromRequest(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim().slice(0, 64);
  return request.headers.get("x-real-ip")?.trim().slice(0, 64) ?? undefined;
}

/** ¿Está configurada la clave secreta de Turnstile? (server-side). */
export function isTurnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}
