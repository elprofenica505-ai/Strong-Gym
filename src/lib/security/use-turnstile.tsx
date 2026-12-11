"use client";

import { useCallback, useState } from "react";
import { TurnstileWidget } from "@/components/security/turnstile-widget";

/**
 * Hook que encapsula el widget de Turnstile + validación server-side
 * (SEG-08). Lo usan los formularios públicos (registro/login).
 *
 * Flujo:
 *  1. El widget produce un token → `setToken` lo guarda.
 *  2. Al enviar, `verify()` manda el token a `/api/captcha` para verificarlo
 *     server-side. Devuelve `{ ok, skipped }`.
 *  3. Si el captcha no está configurado server-side, `verify()` devuelve
 *     `{ ok: true, skipped: true }` y el formulario sigue (no bloquea).
 */

export interface TurnstileState {
  token: string;
  /** ¿El token fue verificado server-side y ok? */
  verified: boolean;
  /** ¿No hay clave secreta server-side (captcha no activo)? */
  skipped: boolean;
  /** ¿Hubo error de verificación? */
  error: boolean;
  /**
   * ¿Está ACTIVO el captcha (hay site key de cliente)? Si es false, el
   * widget no se renderiza y verify() permite pasar sin token para que el
   * registro/login no se bloquee cuando el captcha no está configurado.
   */
  active: boolean;
  /**
   * ¿El widget llegó a cargar y producir un token? Si el captcha está activo
   * pero el widget NO cargó (script bloqueado, dominio no permitido, cache),
   * verify() también permite pasar para que nadie quede atrapado.
   */
  widgetLoaded: boolean;
  /** Reiniciar el widget (p. ej. tras error o submit). */
  reset: () => void;
  /** Verificar el token actual server-side. */
  verify: () => Promise<{ ok: boolean; skipped: boolean }>;
  /** Componente widget listo para renderizar. */
  widget: React.ReactNode;
}

export function useTurnstile(): TurnstileState {
  const [token, setToken] = useState("");
  const [verified, setVerified] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [error, setError] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  // El captcha está activo solo si hay site key de cliente configurado.
  const active = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  // El widget "cargó" si alguna vez produjo un token.
  const [widgetLoaded, setWidgetLoaded] = useState(false);

  const reset = useCallback(() => {
    setToken("");
    setVerified(false);
    setSkipped(false);
    setError(false);
    setResetKey((k) => k + 1);
  }, []);

  const verify = useCallback(async (): Promise<{ ok: boolean; skipped: boolean }> => {
    // Captcha no activo (sin site key) o widget que no llegó a cargar: permite
    // pasar sin token para que el registro/login no se bloquee. Solo se exige
    // y bloquea cuando el captcha está activo, cargó y el token no verifica.
    if (!active || !widgetLoaded) {
      return { ok: true, skipped: true };
    }
    if (!token) {
      setError(true);
      return { ok: false, skipped: false };
    }
    try {
      const response = await fetch("/api/captcha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        setError(true);
        setVerified(false);
        return { ok: false, skipped: false };
      }
      const data = (await response.json().catch(() => null)) as
        | { ok: boolean; skipped?: boolean }
        | null;
      const skippedRes = data?.skipped ?? false;
      setSkipped(skippedRes);
      setVerified(Boolean(data?.ok));
      setError(!Boolean(data?.ok));
      return { ok: Boolean(data?.ok), skipped: skippedRes };
    } catch {
      setError(true);
      setVerified(false);
      return { ok: false, skipped: false };
    }
  }, [token, active, widgetLoaded]);

  const widget = (
    <TurnstileWidget
      label="Verificación de seguridad"
      resetKey={String(resetKey)}
      onToken={(t) => {
        if (t) {
          setWidgetLoaded(true);
          setToken(t);
        } else reset();
      }}
    />
  );

  return { token, verified, skipped, error, active, widgetLoaded, reset, verify, widget };
}
