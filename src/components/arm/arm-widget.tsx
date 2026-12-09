"use client";

/**
 * Widget flotante del asistente ARM (sólo web pública).
 *
 * · Consulta /api/arm con un token anónimo por sesión; si el canal está
 *   apagado no se monta NADA (ni burbuja).
 * · No tapa el contenido: burbuja fija abajo a la derecha, panel que se
 *   minimiza y recuerda el cierre durante la sesión.
 * · Teclado y accesibilidad: Esc cierra, foco al input al abrir,
 *   `aria-expanded` en la burbuja, sin animación con reduced-motion.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { ArmChat, type ArmMensaje } from "./arm-chat";
import { ARM_ROBOT_ICON } from "./arm-icon";

/**
 * Robot que SE MUEVE por TODA la pantalla: barre el perímetro del
 * viewport en un bucle suave (motion-safe). Es pura decoración:
 *   · `pointer-events-none` → NUNCA captura clics, no afecta ningún botón.
 *   · Sólo transforms (GPU) → sin reflow, sin retrasar la interfaz.
 *   · z por debajo del panel/burbuja (que quedan clickeables arriba).
 */
function ArmRoamer() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 motion-safe:animate-arm-roam"
    >
      <Image
        src={ARM_ROBOT_ICON}
        alt=""
        width={96}
        height={96}
        className="motion-safe:animate-arm-bob"
      />
    </div>
  );
}

const TOKEN_KEY = "arm-token";
const MIN_KEY = "arm-min";

/** uuid v4 con la criptografía del navegador (sin dependencias). */
function tokenDeSesion(): string {
  const store = typeof sessionStorage !== "undefined" ? sessionStorage : null;
  if (!store) return crypto.randomUUID();
  const previo = store.getItem(TOKEN_KEY);
  if (previo && /^[0-9a-f-]{36}$/i.test(previo)) return previo;
  const nuevo = crypto.randomUUID();
  store.setItem(TOKEN_KEY, nuevo);
  return nuevo;
}

interface EstadoApi {
  enabled: boolean;
  assistantName: string;
  welcome: string | null;
  mensajes: ArmMensaje[];
}

const VACIO: EstadoApi = {
  enabled: false,
  assistantName: "Asistente",
  welcome: null,
  mensajes: [],
};

export function ArmWidget() {
  const { dict, locale } = useDictionary();
  const [estado, setEstado] = useState<EstadoApi | null>(null);
  const [abierto, setAbierto] = useState(false);
  const tokenRef = useRef<string>("");

  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const t = tokenDeSesion();
    tokenRef.current = t;

    let vivo = true;
    fetch(`/api/arm?token=${encodeURIComponent(t)}&locale=${locale}`)
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((data: Partial<EstadoApi>) => {
        if (!vivo) return;
        setEstado({
          enabled: data.enabled === true,
          assistantName: data.assistantName ?? "Asistente",
          welcome: data.welcome ?? null,
          mensajes: Array.isArray(data.mensajes) ? data.mensajes : [],
        });
      })
      .catch(() => {
        if (vivo) setEstado(VACIO);
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [locale]);

  const cerrar = useCallback(() => {
    setAbierto(false);
    try {
      sessionStorage.setItem(MIN_KEY, "1");
    } catch {
      /* sin sessionStorage el widget sigue funcionando */
    }
  }, []);

  // Esc cierra el panel (accesibilidad).
  useEffect(() => {
    if (!abierto) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") cerrar();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [abierto, cerrar]);

  async function enviar(text: string): Promise<string> {
    const t = tokenRef.current;
    const res = await fetch("/api/arm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: t, text, locale }),
    });
    const data = (await res.json().catch(() => null)) as {
      reply?: string;
      error?: string;
    } | null;
    if (!res.ok || !data?.reply) {
      throw new Error(data?.error ?? "ERROR");
    }
    return data.reply;
  }

  function alternar() {
    setAbierto((prev) => {
      const next = !prev;
      if (next) {
        try {
          sessionStorage.removeItem(MIN_KEY);
        } catch {
          /* opcional */
        }
      }
      return next;
    });
  }

  // Cargando o canal apagado → nada en pantalla.
  if (cargando || !estado?.enabled) return null;

  const { assistantName, welcome, mensajes } = estado;
  const iniciales =
    mensajes.length > 0
      ? mensajes
      : welcome
        ? [{ role: "asistente", text: welcome }]
        : [];

  return (
    <>
      {/* Personaje que se mueve por toda la pantalla (decoración, no bloquea). */}
      <ArmRoamer />

      <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6 motion-safe:animate-rise">
        {abierto ? (
          <div className="pointer-events-auto h-[min(30rem,calc(100dvh-8rem))] w-[min(22rem,calc(100vw-2rem))]">
            <ArmChat
              assistantName={assistantName}
              mensajes={iniciales}
              onSend={enviar}
              onClose={cerrar}
              open={abierto}
            />
          </div>
        ) : null}

        <ArmBubble abierto={abierto} onToggle={alternar} />
      </div>
    </>
  );
}

/**
 * Burbuja flotante: exportada aparte para las pruebas de UI (aria-expanded,
 * etiqueta y animación sólo con motion-safe).
 */
export function ArmBubble({
  abierto,
  onToggle,
}: {
  abierto: boolean;
  onToggle: () => void;
}) {
  const { dict } = useDictionary();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={abierto}
      aria-controls="arm-panel"
      aria-label={abierto ? dict.arm.close : dict.arm.open}
      className="pointer-events-auto flex size-14 items-center justify-center rounded-full border border-brand/40 bg-brand shadow-xl shadow-black/40 transition hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-safe:animate-float"
    >
      {abierto ? (
        <X aria-hidden="true" className="size-6" />
      ) : (
        <Image
          src={ARM_ROBOT_ICON}
          alt=""
          aria-hidden="true"
          width={30}
          height={30}
          className="block"
        />
      )}
    </button>
  );
}
