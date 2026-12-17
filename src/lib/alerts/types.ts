/** Tipos y utilidades compartidas para alertas operativas de Caja. */

export const OPERATIONAL_ALERT_KINDS = [
  "order_new",
  "order_payment_reported",
  "lead_trial",
  "contact_message",
  "arm_chat",
  "booking_new",
] as const;

export type OperationalAlertKind = (typeof OPERATIONAL_ALERT_KINDS)[number];

/** Frecuencia de repetición sonora en Caja (60 s). */
export const CAJA_ALERT_REPEAT_MS = 60_000;

/** Frecuencia de recordatorio al dueño por Telegram si sigue sin revisar (10 min). */
export const OWNER_ESCALATION_INTERVAL_MS = 10 * 60_000;

export interface OperationalAlertItem {
  id: string;
  kind: OperationalAlertKind;
  title: string;
  summary: string;
  actorLabel: string | null;
  contactHint: string | null;
  amountNio: number | null;
  targetPath: string;
  createdAt: string;
  /** Solo presente para admin/superadmin; nunca se envía a Caja. */
  reviewedAt?: string | null;
  reviewedByName?: string | null;
  responseSeconds?: number | null;
  escalationCount?: number;
  lastEscalatedAt?: string | null;
}

const KIND_LABELS_ES: Record<OperationalAlertKind, string> = {
  order_new: "Pedido online",
  order_payment_reported: "Pago por verificar",
  lead_trial: "Prospecto / Prueba",
  contact_message: "Mensaje web",
  arm_chat: "Chat ARM",
  booking_new: "Reserva online",
};

const KIND_LABELS_EN: Record<OperationalAlertKind, string> = {
  order_new: "Online order",
  order_payment_reported: "Payment to verify",
  lead_trial: "Trial / Lead",
  contact_message: "Contact message",
  arm_chat: "ARM chat",
  booking_new: "Class booking",
};

export function alertKindLabel(
  kind: OperationalAlertKind,
  locale: "es" | "en" = "es",
): string {
  return (locale === "en" ? KIND_LABELS_EN[kind] : KIND_LABELS_ES[kind]) ?? kind;
}

/** Garantiza que `targetPath` siempre navegue dentro de `/panel/`. */
export function safePanelTargetPath(path: string | null | undefined): string {
  if (!path || typeof path !== "string") return "/panel/operacion";
  const trimmed = path.trim();
  if (!trimmed.startsWith("/panel/") || trimmed.startsWith("//")) {
    return "/panel/operacion";
  }
  return trimmed.slice(0, 160);
}

/** Formatea minutos/horas transcurridos desde `createdAt`. */
export function formatElapsedWait(
  createdAt: string,
  nowMs: number,
  locale: "es" | "en" = "es",
): string {
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) return "";
  const totalMinutes = Math.max(0, Math.floor((nowMs - parsed) / 60_000));
  if (totalMinutes < 1) return locale === "en" ? "just now" : "recién";
  if (totalMinutes < 60) {
    return locale === "en" ? `${totalMinutes} min ago` : `hace ${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (locale === "en") return mins > 0 ? `${hours}h ${mins}m ago` : `${hours}h ago`;
  return mins > 0 ? `hace ${hours} h ${mins} min` : `hace ${hours} h`;
}

/** Formatea importe en Córdobas (NIO) sin decimales innecesarios si es entero. */
export function formatNioAlert(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat("es-NI", {
    minimumFractionDigits: Math.abs(safe % 1) < 0.005 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `C$ ${formatted}`;
}
