/** Roles que pueden contar con un manual operativo propio. */
export type ManualRole = "caja" | "cliente" | "entrenador" | "administrador";

/** Nivel de énfasis para avisos y notas al margen. */
export type ManualCalloutTone = "brand" | "info" | "warn";

/** Paso numerado dentro de una diapositiva con captura real. */
export interface ManualStep {
  title: string;
  detail: string;
}

/** Aviso breve destacado al pie del panel de explicación. */
export interface ManualCallout {
  tone: ManualCalloutTone;
  label: string;
  text: string;
}

/** Fase del mapa general (diapositiva 2). */
export interface ManualPhase {
  number: string;
  title: string;
  summary: string;
  slides: string;
}

/** Regla operativa clave o buena práctica. */
export interface ManualRule {
  title: string;
  detail: string;
}

/** Fila de referencia rápida (tarifas, atajos o estados). */
export interface ManualRefRow {
  label: string;
  value: string;
  note?: string;
}

/** Pregunta frecuente o solución rápida. */
export interface ManualFaq {
  question: string;
  answer: string;
}

export interface ManualCoverSlide {
  id: string;
  kind: "cover";
  kicker: string;
  title: string;
  accent: string;
  subtitle: string;
  meta: { label: string; value: string }[];
  audience: string;
}

export interface ManualOverviewSlide {
  id: string;
  kind: "overview";
  section: string;
  title: string;
  subtitle: string;
  phases: ManualPhase[];
  rules: ManualRule[];
}

export interface ManualScreenSlide {
  id: string;
  kind: "screen";
  section: string;
  stepTag: string;
  title: string;
  lead: string;
  /** Ruta pública bajo `public/`, ej. `/images/manual/caja/02-ingreso.jpg`. */
  image: string;
  imageAlt: string;
  caption: string;
  /** Si la captura es alta (p. ej. vista de móvil o formulario), `contain` evita recortes. */
  imageFit?: "cover" | "contain";
  /** Posición vertical opcional para la vista previa (`top` | `center`). */
  imagePosition?: "top" | "center";
  steps: ManualStep[];
  callout?: ManualCallout;
}

export interface ManualReferenceSlide {
  id: string;
  kind: "reference";
  section: string;
  title: string;
  subtitle: string;
  refHeading: string;
  refFootnote?: string;
  rows: ManualRefRow[];
  faqHeading: string;
  faqs: ManualFaq[];
  closing: string;
}

export type ManualSlide =
  | ManualCoverSlide
  | ManualOverviewSlide
  | ManualScreenSlide
  | ManualReferenceSlide;

export interface ManualDeck {
  role: ManualRole;
  title: string;
  shortTitle: string;
  description: string;
  version: string;
  updatedAt: string;
  /** Nombre del archivo `.pptx` dentro de `docs/`. */
  pptxFilename: string;
  slides: ManualSlide[];
}
