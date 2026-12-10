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

  const reset = useCallback(() => {
    setToken("");
    setVerified(false);
    setSkipped(false);
    setError(false);
    setResetKey((k) => k + 1);
  }, []);

  const verify = useCallback(async (): Promise<{ ok: boolean; skipped: boolean }> => {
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
  }, [token]);

  const widget = (
    <TurnstileWidget
      label="Verificación de seguridad"
      resetKey={String(resetKey)}
      onToken={(t) => {
        if (t) setToken(t);
        else reset();
      }}
    />
  );

  return { token, verified, skipped, error, reset, verify, widget };
}
