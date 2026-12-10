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
import { playOpen } from "@/lib/sound";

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
  // Se inicializa desde la sesión previa (si la hay) para que el robot
  // vuelva donde lo dejaste; el initializer se ejecuta una sola vez.
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(POS_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as { x: number; y: number };
        if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) return parsed;
      }
    } catch {
      /* ignore */
    }
    return null;
  });
  const [arrastrando, setArrastrando] = useState(false);
  const [scrollando, setScrollando] = useState(false);
  const dragRef = useRef<Arrastre | null>(null);
  const posRef = useRef<{ x: number; y: number } | null>(pos);
  /** Verdadero cuando el gesto fue un arrastre (no un toque). Se usa para
   *  no doble-abrir el chat en el click posterior a un arrastre. */
  const fueArrastreRef = useRef(false);

  /** Umbral (px) para distinguir toque de arrastre. */
  const TAP_UMBRAL = 10;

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
    const next = !abierto;
    if (next) {
      // Sonido de apertura (gesto de usuario: el AudioContext se permite).
      playOpen();
      try {
        sessionStorage.removeItem(MIN_KEY);
      } catch {
        /* opcional */
      }
    }
    setAbierto(next);
  }

  // ---- Arrastrar el robot (posición manual, recordada por sesión) ----
  type Arrastre = {
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    moved: boolean;
  };

  /** Toque o arrastre del robot. Se distingue por movimiento:
   *  · Toque (sin moverse): abre el chat desde donde esté el robot, sin
   *    saltar a ninguna esquina (la animación sigue hasta que el panel
   *    ocupa su lugar).
   *  · Arrastre (con moverse): detiene la animación y sigue el robot
   *    desde su posición actual, sin saltos. */
  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (abierto) return; // con el chat abierto no se toca el robot
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: 0,
      baseY: 0,
      moved: false,
    };
    fueArrastreRef.current = false;
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.moved) {
      // Ya se confirmó el arrastre: sigue moviendo.
      if (drag) aplicarArrastre(e, drag);
      return;
    }
    // Toque potencial: only se confirma arrastre si se mueve más del umbral.
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) < TAP_UMBRAL) return; // aun es un toque

    // Se confirmó arrastre: captura la posición ACTUAL del robot (rect)
    // para que no salte a la esquina base, y deja de animar.
    drag.moved = true;
    setArrastrando(true);
    const rect = (e.currentTarget as Element).getBoundingClientRect();
    drag.baseX = rect.left;
    drag.baseY = rect.top;
    const base = { x: drag.baseX, y: drag.baseY };
    posRef.current = base;
    setPos(base);
    aplicarArrastre(e, drag);
  }

  function aplicarArrastre(
    e: React.PointerEvent<HTMLButtonElement>,
    drag: Arrastre,
  ) {
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    let nx = drag.baseX + dx;
    let ny = drag.baseY + dy;
    // Clamar al área segura del viewport (112px = size-28 del botón en
    // escritorio, el mayor; es seguro para todos los breakpoints).
    const maxX = window.innerWidth - MARGEN - 112;
    const maxY = window.innerHeight - MARGEN - 112;
    nx = Math.max(MARGEN, Math.min(maxX, nx));
    ny = Math.max(MARGEN, Math.min(maxY, ny));
    const next = { x: nx, y: ny };
    posRef.current = next;
    setPos(next);
  }

  function finalizarArrastre(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (drag.moved) {
      // Fue arrastre: guarda la posición y evita que el click abra el chat.
      fueArrastreRef.current = true;
      try {
        if (posRef.current)
          sessionStorage.setItem(POS_KEY, JSON.stringify(posRef.current));
      } catch {
        /* ignore */
      }
    }
    setArrastrando(false);
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  /** Abre/cierra el chat. Si el gesto anterior fue un arrastre, se ignora
   *  el click posterior para no abrir (o cerrar) el chat por error. */
  function toggleChat() {
    if (fueArrastreRef.current) {
      fueArrastreRef.current = false;
      return;
    }
    alternar();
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
  // cabecera) se muestra CENTRADO en la pantalla. Al cerrar, vuelve el
  // mismo robot flotante.
  if (abierto) {
    return (
      <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4 motion-safe:animate-rise">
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

  // Movimiento automático: el robot recorre la pantalla cuando no tiene una
  // posición manual guardada. Si el usuario hace scroll o está arrastrando,
  // se PAUSA la animación con `animation-play-state: paused` para que se
  // quede donde está. Antes se quitaba la clase de animación, lo que hacía
  // que saltara de vuelta a la esquina superior izquierda (su posición base)
  // al tocar la pantalla. motion-safe lo apaga con prefers-reduced-motion.
  const animan = !pos;
  const animatePaused = animan && (scrollando || arrastrando);
  const estilo = pos
    ? { transform: `translate(${pos.x}px, ${pos.y}px)` }
    : { animationPlayState: animatePaused ? "paused" : "running" };

  return (
    <div className="pointer-events-none fixed top-0 left-0 z-40 motion-safe:animate-rise">
      <ArmBubble
        abierto={false}
        onToggle={toggleChat}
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
 * · El wrapper (del tamaño del círculo) porta la animación de recorrido
 *   y la posición de arrastre. La etiqueta llamativa 「Asistente Strong
 *   Gym」 se posciona ABSOLUTA arriba, como placa de nombre, sin aumentar
 *   el ancho del grupo (así el recorrido sigue calculando con el tamaño
 *   del círculo y no se sale del viewport).
 * · El círculo es más grande en escritorio (size responsivo).
 * · Cuando `drifting` recorre toda la pantalla (motion-safe).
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
    <div
      className={[
        "relative inline-flex",
        drifting ? "motion-safe:animate-arm-roam" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 left-1/2 z-10 w-max max-w-[12rem] -translate-x-1/2 whitespace-nowrap rounded-full bg-brand px-3 py-1 text-center text-[0.65rem] font-bold uppercase tracking-wide text-onbrand shadow-lg shadow-black/40 sm:text-sm"
      >
        Asistente Strong Gym
      </span>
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
        style={{ touchAction: "none" }}
        className="pointer-events-auto flex size-20 shrink-0 items-center justify-center rounded-full border border-line bg-cloud/80 shadow-xl shadow-black/40 transition hover:bg-cloud focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:size-24 lg:size-28"
      >
        {abierto ? (
          <X aria-hidden="true" className="size-7" />
        ) : (
          <Image
            src={ARM_ROBOT_ICON}
            alt=""
            aria-hidden="true"
            width={56}
            height={56}
            className="block size-14 sm:size-16 lg:size-20"
          />
        )}
      </button>
    </div>
  );
}
