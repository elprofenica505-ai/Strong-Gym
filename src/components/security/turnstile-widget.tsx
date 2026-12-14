"use client";

import { useEffect, useRef } from "react";

/**
 * Widget de Cloudflare Turnstile para protección de formularios públicos
 * (registro, login, envío público). (SEG-08)
 *
 * Renderiza el widget de Turnstile con el `site key` público (NEXT_PUBLIC_
 * TURNSTILE_SITE_KEY) y llama a `onToken` con el token cuando se resuelve.
 * El token **no se guarda**: el cliente lo manda a `/api/captcha` para
 * verificarlo server-side antes de enviar el formulario.
 *
 * Props:
 *  - `onToken(token)`: se llama con el token válido (o "" si se resetea).
 *  - `resetKey`: cuando cambia, se resetea el widget (p. ej. tras un error).
 *  - `theme`: "light" | "dark" | "auto" (default "auto").
 *
 * Sin `site key` configurado, no se renderiza nada y `onToken` nunca se
 * llama con un token: el formulario seguiría funcionando sin captcha
 * (el servidor decide si lo exige).
 */

interface TurnstileWidgetProps {
  onToken: (token: string) => void;
  resetKey?: string;
  theme?: "light" | "dark" | "auto";
  /** Texto/aria para accesibilidad. */
  label?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
          action?: string;
        },
      ) => string;
      remove: (id: string) => void;
      reset: (id?: string) => void;
    };
  }
}

export function TurnstileWidget({
  onToken,
  resetKey,
  theme = "auto",
  label = "Verificación de seguridad",
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();

  useEffect(() => {
    if (!containerRef.current || !siteKey || !window.turnstile) return;
    // Limpiar widget previo.
    if (widgetIdRef.current) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        /* noop */
      }
      widgetIdRef.current = null;
    }
    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      theme,
      action: "strong-gym-form",
      callback: (token: string) => onToken(token),
      "expired-callback": () => onToken(""),
      "error-callback": () => onToken(""),
    });
  }, [siteKey, theme, onToken]);

  // Reiniciar el widget cuando cambia `resetKey` (p. ej. tras error de submit).
  useEffect(() => {
    if (!resetKey || !window.turnstile || !widgetIdRef.current) return;
    window.turnstile.reset(widgetIdRef.current);
  }, [resetKey]);

  // Cargar el script de Turnstile una vez.
  useEffect(() => {
    if (!siteKey) return;
    if (window.turnstile) return;
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      // El callback de onload no garantiza que window.turnstile esté listo
      // inmediatamente; el efecto de render lo revisa en su ejecución.
    };
    document.head.appendChild(script);
  }, [siteKey]);

  if (!siteKey) return null;

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={label}
      className="turnstile-widget min-h-[65px]"
    />
  );
}
