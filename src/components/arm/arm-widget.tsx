"use client";

/**
 * Widget único del asistente ARM (sólo web pública).
 *
 * · UN SOLO robot: la imagen del asistente es a la vez el elemento
 *   flotante y el botón que abre el chat. No hay robots decorativos
 *   separados ni widgets duplicados.
 * · Movimiento seguro: cuando está inactivo se desliza LATERALmente
 *   (motion-safe, transforms GPU) dentro del área segura de la pantalla;
 *   no tapa header, menú, CTA ni navegación. Se detiene al abrir el chat
 *   o al hacer scroll, y se puede arrastrar manualmente (posición
 *   recordada por sesión). Con prefers-reduced-motion queda fijo.
 * · Chat REAL: consulta /api/arm (GET historial + POST respuesta), con
 *   token anónimo por sesión. Si el canal está apagado no se monta nada.
 * · Accesibilidad: Esc cierra, aria-expanded, foco al input, sin animación
 *   cuando el usuario pide reducir movimiento.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { ArmChat, type ArmMensaje } from "./arm-chat";
import { ARM_ROBOT_ICON } from "./arm-icon";

const TOKEN_KEY = "arm-token";
const MIN_KEY = "arm-min";
const POS_KEY = "arm-pos";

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

/** Margen seguro para que el robot no salga del viewport ni tape UI. */
const MARGEN = 16;

export function ArmWidget() {
  const { dict, locale } = useDictionary();
  const [estado, setEstado] = useState<EstadoApi | null>(null);
  const [abierto, setAbierto] = useState(false);
  const tokenRef = useRef<string>("");
  const [cargando, setCargando] = useState(true);

  // Posición manual (arrastre) y flag de arrastre / scroll.
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [scrollando, setScrollando] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
  } | null>(null);
  const posRef = useRef<{ x: number; y: number } | null>(null);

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

  // Pausar el movimiento mientras el usuario hace scroll (área segura).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      setScrollando(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setScrollando(false), 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchmove", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchmove", onScroll);
      if (timer) clearTimeout(timer);
    };
  }, []);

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

  // ---- Arrastrar el robot (posición manual, recordada por sesión) ----
  function leerPosInicial(): { x: number; y: number } {
    if (posRef.current) return posRef.current;
    try {
      const raw = sessionStorage.getItem(POS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { x: number; y: number };
        if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
          posRef.current = parsed;
          return parsed;
        }
      }
    } catch {
      /* ignore */
    }
    return { x: 0, y: 0 };
  }

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (abierto) return; // con el chat abierto no se arrastra
    const base = leerPosInicial();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: base.x,
      baseY: base.y,
    };
    setArrastrando(true);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    let nx = drag.baseX + dx;
    let ny = drag.baseY + dy;
    // Clamar al área segura del viewport.
    const maxX = window.innerWidth - MARGEN - 56; // 56px = size-14 del botón
    const maxY = window.innerHeight - MARGEN - 56;
    nx = Math.max(MARGEN, Math.min(maxX, nx));
    ny = Math.max(MARGEN, Math.min(maxY, ny));
    const next = { x: nx, y: ny };
    posRef.current = next;
    setPos(next);
  }

  function finalizarArrastre(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    setArrastrando(false);
    try {
      if (posRef.current) sessionStorage.setItem(POS_KEY, JSON.stringify(posRef.current));
    } catch {
      /* ignore */
    }
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  // Cargando o canal apagado → nada en pantalla (no se muestra como disponible).
  if (cargando || !estado?.enabled) return null;

  const { assistantName, welcome, mensajes } = estado;
  const iniciales =
    mensajes.length > 0
      ? mensajes
      : welcome
        ? [{ role: "asistente", text: welcome }]
        : [];

  // Con chat abierto no hay robot flotante: el panel (con el robot en la
  // cabecera) ocupa su lugar. Al cerrar, vuelve el mismo robot flotante.
  if (abierto) {
    return (
      <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6 motion-safe:animate-rise">
        <div className="pointer-events-auto h-[min(30rem,calc(100dvh-8rem))] w-[min(22rem,calc(100vw-2rem))]">
          <ArmChat
            assistantName={assistantName}
            mensajes={iniciales}
            onSend={enviar}
            onClose={cerrar}
            open={abierto}
          />
        </div>
      </div>
    );
  }

  // Movimiento automático: sólo si no se arrastró, no hay scroll y el chat
  // está cerrado. motion-safe lo apaga con prefers-reduced-motion.
  const animan = !arrastrando && !scrollando && !pos;
  const estilo = pos
    ? { transform: `translate(${pos.x}px, ${pos.y}px)` }
    : undefined;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-40 motion-safe:animate-rise">
      <ArmBubble
        abierto={false}
        onToggle={alternar}
        drifting={animan}
        style={estilo}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finalizarArrastre}
        onPointerCancel={finalizarArrastre}
        robotLabel={dict.arm.open}
      />
    </div>
  );
}

/**
 * Robot flotante único: la imagen del asistente es el botón que abre el
 * chat. Exportado aparte para las pruebas de UI.
 *
 * · Cuando `drifting` se desliza lateralmente (motion-safe).
 * · Si `style` trae una posición (arrastre), se respeta y no anima.
 * · `touch-action: none` permite arrastrar sin mover la página.
 */
export function ArmBubble({
  abierto,
  onToggle,
  drifting = false,
  style,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  robotLabel,
}: {
  abierto: boolean;
  onToggle: () => void;
  drifting?: boolean;
  style?: React.CSSProperties;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  robotLabel?: string;
}) {
  const { dict } = useDictionary();
  return (
    <button
      type="button"
      onClick={onToggle}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      aria-expanded={abierto}
      aria-controls="arm-panel"
      aria-label={abierto ? dict.arm.close : robotLabel ?? dict.arm.open}
      style={{ touchAction: "none", ...style }}
      className={[
        "pointer-events-auto flex size-14 shrink-0 items-center justify-center rounded-full border border-brand/40 bg-brand shadow-xl shadow-black/40 transition hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        drifting ? "motion-safe:animate-arm-drift" : "",
      ]
        .filter(Boolean)
        .join(" ")}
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
