"use client";

/**
 * Personaje del asistente ARM: un fisicoculturista ROBOTICO humanoide.
 *
 * · SVG inline sin dependencias ni imágenes externas (liviano, no rastreable).
 * · Posada de HÉROE: brazos flexados arriba con bíceps grandes, pecho
 *   y hombros marcados, camisa roja de Strong Gym con el texto de marca.
 * · Paleta impactante y coherente: cuerpo metálico con brillos, camisa
 *    roja de marca, visor rojo luminoso y acentos blancos.
 * · Decorativo por diseño: `pointer-events-none` — NUNCA intercepta clics,
 *   se pinta encima de todo sin retrasar ni afectar los botones.
 * · El movimiento se aplica con `motion-safe` en el punto de uso,
 *   respetando `prefers-reduced-motion`.
 */

interface Props {
  /** Tamaño del contenedor en px. */
  size?: number;
  /** Clase adicional para animaciones (motion-safe). */
  className?: string;
  /** Color de marca (inyectable para el tema). */
  brand?: string;
}

export function ArmRobot({ size = 64, className, brand = "#e0212a" }: Props) {
  const h = (size * 260) / 200;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 260"
      width={size}
      height={h}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {/* Cuerpo metálico con brillo */}
        <linearGradient id="arm-metal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#eef2f7" />
          <stop offset="45%" stopColor="#b9c2cf" />
          <stop offset="100%" stopColor="#7f8a98" />
        </linearGradient>
        <linearGradient id="arm-metal-dark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#c2cad4" />
          <stop offset="100%" stopColor="#8b94a2" />
        </linearGradient>
        {/* Camisa roja de marca */}
        <linearGradient id="arm-shirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={brand} />
          <stop offset="100%" stopColor="#a30f17" />
        </linearGradient>
        {/* Visor luminoso */}
        <linearGradient id="arm-visor" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ff7a82" />
          <stop offset="50%" stopColor={brand} />
          <stop offset="100%" stopColor="#8f0f15" />
        </linearGradient>
      </defs>

      {/* Sombra bajo los pies */}
      <ellipse cx="100" cy="252" rx="52" ry="9" fill="#000" opacity="0.22" />

      {/* ===================== PIERNAS (musculadas) ===================== */}
      <path
        d="M74 172c-6 18-4 44 2 60 3 8 8 10 12 10h-8c-6 0-10-6-9-14-1-12 0-32 4-46Z"
        fill="url(#arm-metal-dark)"
      />
      <path
        d="M126 172c6 18 4 44-2 60-3 8-8 10-12 10h8c6 0 10-6 9-14 1-12 0-32-4-46Z"
        fill="url(#arm-metal)"
      />
      {/* Rodillas metálicas */}
      <circle cx="80" cy="214" r="9" fill="#9aa3af" />
      <circle cx="120" cy="214" r="9" fill="#7f8a98" />
      {/* Botas */}
      <path d="M66 238h26c4 0 6 2 6 6v6H64v-12c0-5 2-9 6-9Z" fill="#3a424c" />
      <path d="M108 238h26c4 0 6 2 6 6v6h-38v-12c0-5 2-9 6-9Z" fill="#2f3640" />

      {/* ===================== TORSО: camisa de Strong Gym ===================== */}
      {/* Hombros + pectorales (muestra la musculatura bajo la camisa) */}
      <path
        d="M40 96c-16-8-10-34 20-40 10-3 20-2 30 2 10 4 20 2 30-2 30 6 36 32 20 40l-4 62H44l-4-62Z"
        fill="url(#arm-shirt)"
      />
      {/* Detalle del pecho / línea central de la camisa */}
      <path d="M100 96v54" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="3" />
      {/* Texto de marca */}
      <text
        x="100"
        y="138"
        textAnchor="middle"
        fontSize="20"
        fontWeight="800"
        fill="#ffffff"
        letterSpacing="1"
      >
        STRONG GYM
      </text>
      {/* Cuello robótico */}
      <rect x="88" y="78" width="24" height="16" rx="6" fill="url(#arm-metal-dark)" />
      <rect x="84" y="74" width="32" height="8" rx="4" fill="url(#arm-metal)" />

      {/* ===================== BRAZOS FLEXADOS (bíceps grandes) ===================== */}
      {/* Brazo izquierdo (flexo) */}
      <path
        d="M42 100c-26-2-34-30-22-50 8-12 22-12 30 0 6 9 2 20-10 24-12 4-16 2-14-8 1-12 14-12 20-4 5 7-2 22-14 28-10 5-16 2-14-10Z"
        fill="url(#arm-metal)"
      />
      <path
        d="M44 108c-22-2-28-26-18-42 7-10 20-10 27 0"
        stroke="#ffffff"
        strokeOpacity="0.25"
        strokeWidth="3"
        fill="none"
      />
      {/* Mano / guantelete izquierdo */}
      <path
        d="M18 60c-6-2-12 3-12 11 0 6 5 9 11 8 4 0 6-2 7-5l3-6c0-3-2-5-5-5Z"
        fill="#4a525c"
      />
      {/* Bíceps izquierdo marcado */}
      <circle cx="26" cy="92" r="15" fill="url(#arm-metal-dark)" />
      <circle cx="26" cy="92" r="7" fill="#ffffff" fillOpacity="0.18" />

      {/* Brazo derecho (flexo) */}
      <path
        d="M158 100c26-2 34-30 22-50-8-12-22-12-30 0-6 9-2 20 10 24 12 4 16 2 14-8-1-12-14-12-20-4-5 7 2 22 14 28 10 5 16 2 14-10Z"
        fill="url(#arm-metal)"
      />
      <path
        d="M156 108c22-2 28-26 18-42-7-10-20-10-27 0"
        stroke="#ffffff"
        strokeOpacity="0.25"
        strokeWidth="3"
        fill="none"
      />
      {/* Mano / guantelete derecho */}
      <path
        d="M182 60c6-2 12 3 12 11 0 6-5 9-11 8-4 0-6-2-7-5l-3-6c0-3 2-5 5-5Z"
        fill="#3a424c"
      />
      {/* Bíceps derecho marcado */}
      <circle cx="174" cy="92" r="15" fill="url(#arm-metal)" />
      <circle cx="174" cy="92" r="7" fill="#ffffff" fillOpacity="0.18" />

      {/* ===================== CABEZA / CASCO ROBOTICO ===================== */}
      <rect x="70" y="14" width="60" height="48" rx="16" fill="url(#arm-metal)" />
      <rect x="70" y="14" width="60" height="48" rx="16" fill="#ffffff" fillOpacity="0.1" />
      {/* Visor luminoso */}
      <path d="M78 32h44a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H78a6 6 0 0 1-6-6v-8a6 6 0 0 1 6-6Z" fill="url(#arm-visor)" />
      <path d="M84 38h32" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="3" />
      {/* Ojos */}
      <circle cx="92" cy="44" r="4" fill="#ffffff" />
      <circle cx="108" cy="44" r="4" fill="#ffffff" />
      {/* Antena con esfera roja */}
      <rect x="96" y="2" width="8" height="16" rx="4" fill="url(#arm-metal-dark)" />
      <circle cx="100" cy="2" r="7" fill={brand} />
      <circle cx="97" cy="0" r="2.5" fill="#ffb3b9" />
    </svg>
  );
}

export default ArmRobot;
