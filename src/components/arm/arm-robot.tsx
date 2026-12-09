"use client";

/**
 * Personaje del asistente ARM: un fisicoculturista robótico humanoide.
 *
 * · SVG inline sin dependencias ni imágenes externas (no rastreable, liviano).
 * · Camisa roja de Strong Gym con el texto de marca.
 * · Músculos grandes: hombros, pectorales, bíceps marcados.
 * · Decorativo por diseño: `pointer-events-none` — NUNCA intercepta clics
 *   y se pinta encima de todo sin retrasar ni afectar los botones.
 * · El movimiento (flotación + brazo que flexa) se aplica con `motion-safe`
 *   en el punto de uso, respetando `prefers-reduced-motion`.
 */

interface Props {
  /** Tamaño del contenedor en px (por defecto 44, igual que la avatar viejo). */
  size?: number;
  /** Clase adicional para animaciones (motion-safe). */
  className?: string;
}

/**
 * Dibuja el robot. Las piezas son paths/rects simples; el color de marca
 * (`#d81a22`) se inyecta por props para que el tema cambie sin tocar el SVG.
 */
export function ArmRobot({ size = 44, className, brand = "#d81a22" }: Props & { brand?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 160"
      width={size}
      height={(size * 160) / 120}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Sombra bajo los pies (evita el «flotante» delicioso) */}
      <ellipse cx="60" cy="154" rx="34" ry="6" fill="#000" opacity="0.18" />

      {/* ---- Piernas (musculadas, robóticas) ---- */}
      <rect x="44" y="112" width="15" height="34" rx="6" fill="#9aa3af" />
      <rect x="61" y="112" width="15" height="34" rx="6" fill="#8b939d" />
      <rect x="40" y="144" width="23" height="10" rx="4" fill="#5b6470" />
      <rect x="57" y="144" width="23" height="10" rx="4" fill="#525c66" />

      {/* ---- Torso: camisa de Strong Gym ---- */}
      {/* Hombros / pectorales */}
      <path
        d="M26 58c-4-12 6-20 18-19 6 0 10 2 14 5 4-3 8-5 14-5 12-1 22 7 18 19l-2 28H28l-2-28Z"
        fill={brand}
      />
      {/* Cuello robótico */}
      <rect x="52" y="46" width="16" height="10" rx="4" fill="#7b848e" />
      <rect x="50" y="44" width="20" height="6" rx="3" fill="#9aa3af" />
      {/* Detalle de la camisa: línea central + texto de marca */}
      <path d="M60 58v27" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="2" />
      <text
        x="60"
        y="74"
        textAnchor="middle"
        fontSize="9"
        fontWeight="700"
        fill="#ffffff"
        letterSpacing="0.5"
      >
        STRONG GYM
      </text>

      {/* ---- Brazos con bíceps grandes ---- */}
      {/* Brazo izquierdo (flexo) */}
      <path
        d="M24 60c-10-2-18 4-16 12 1 5 6 9 13 8 4 0 6-2 7-5l4-9c0-2-2-4-5-5Z"
        fill={brand}
      />
      <circle cx="17" cy="74" r="9" fill={brand} />
      <circle cx="17" cy="74" r="4" fill="#ffffff" fillOpacity="0.35" />
      {/* Brazo derecho (flexo) */}
      <path
        d="M96 60c10-2 18 4 16 12-1 5-6 9-13 8-4 0-6-2-7-5l-4-9c0-2 2-4 5-5Z"
        fill={brand}
      />
      <circle cx="103" cy="74" r="9" fill={brand} />
      <circle cx="103" cy="74" r="4" fill="#ffffff" fillOpacity="0.35" />

      {/* ---- Cabeza / casco robótico ---- */}
      <rect x="44" y="18" width="32" height="26" rx="10" fill="#b8c0c9" />
      <rect x="44" y="18" width="32" height="26" rx="10" fill="#ffffff" fillOpacity="0.08" />
      {/* Visor */}
      <rect x="50" y="26" width="20" height="9" rx="4" fill="#1f2933" />
      <rect x="53" y="29" width="6" height="3" rx="1.5" fill={brand} />
      <rect x="61" y="29" width="6" height="3" rx="1.5" fill={brand} />
      {/* Antena con esfera roja */}
      <rect x="58" y="10" width="4" height="10" rx="2" fill="#7b848e" />
      <circle cx="60" cy="8" r="4" fill={brand} />
    </svg>
  );
}

export default ArmRobot;
