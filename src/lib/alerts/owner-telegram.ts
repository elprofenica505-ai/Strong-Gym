/**
 * Envío de alertas operativas al **Telegram del dueño** (grupo privado con Temas).
 *
 * AISLAMIENTO ESTRICTO:
 *  - Usa únicamente `TELEGRAM_OWNER_BOT_TOKEN` y `TELEGRAM_OWNER_CHAT_ID`.
 *  - NUNCA lee ni hace fallback a `TELEGRAM_BOT_TOKEN` ni `TELEGRAM_CHAT_ID`,
 *    que pertenecen exclusivamente al bot técnico de errores del desarrollador.
 *  - Mejor esfuerzo: timeout corto (3.5 s), nunca lanza excepciones hacia el
 *    flujo de negocio y nunca registra tokens, chat IDs ni datos personales.
 */

export type OwnerTelegramTopic = "pagos" | "entradas" | "alertas";

export interface OwnerTelegramConfig {
  botToken: string;
  chatId: string;
  topics: Record<OwnerTelegramTopic, number | undefined>;
}

export interface SendOwnerTelegramResult {
  sent: boolean;
  reason?: "unconfigured" | "http_error" | "network_error";
  status?: number;
}

const TELEGRAM_TIMEOUT_MS = 3_500;
const MANAGUA_TZ = "America/Managua";

function parseThreadId(raw: string | undefined): number | undefined {
  const trimmed = raw?.trim();
  if (!trimmed || !/^\d{1,12}$/.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/** Lee la configuración del bot del dueño sin ningún fallback al bot técnico. */
export function readOwnerTelegramConfig(
  env: Record<string, string | undefined> = process.env,
): OwnerTelegramConfig | null {
  const botToken = env.TELEGRAM_OWNER_BOT_TOKEN?.trim() ?? "";
  const chatId = env.TELEGRAM_OWNER_CHAT_ID?.trim() ?? "";
  if (!botToken || !chatId) return null;
  return {
    botToken,
    chatId,
    topics: {
      pagos: parseThreadId(env.TELEGRAM_OWNER_TOPIC_PAGOS),
      entradas: parseThreadId(env.TELEGRAM_OWNER_TOPIC_ENTRADAS),
      alertas: parseThreadId(env.TELEGRAM_OWNER_TOPIC_ALERTAS),
    },
  };
}

export function isOwnerTelegramConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return readOwnerTelegramConfig(env) !== null;
}

/** Escapa texto dinámico para `parse_mode: "HTML"` de Telegram. */
export function escapeTelegramHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Recorta un texto en una sola línea legible. */
export function clipLine(value: string | null | undefined, max = 140): string {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

/** Hora local de Nicaragua (para cuadrar con las cámaras del gimnasio). */
export function formatManaguaClock(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("es-NI", {
      timeZone: MANAGUA_TZ,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/** Fecha local YYYY-MM-DD de Nicaragua (coincide con `client_visits.local_day`). */
export function managuaLocalDay(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: MANAGUA_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    /* fallback UTC abajo */
  }
  return date.toISOString().slice(0, 10);
}

/** Envía un mensaje HTML al tema indicado del grupo privado del dueño. */
export async function sendOwnerTelegram(
  topic: OwnerTelegramTopic,
  htmlLines: Array<string | null | undefined | false>,
  opts?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  },
): Promise<SendOwnerTelegramResult> {
  const config = readOwnerTelegramConfig(opts?.env);
  if (!config) return { sent: false, reason: "unconfigured" };

  const text = htmlLines
    .filter((line): line is string => typeof line === "string" && line.length > 0)
    .join("\n")
    .slice(0, 3_900);
  if (!text) return { sent: false, reason: "unconfigured" };

  const threadId = config.topics[topic];
  const payload: Record<string, unknown> = {
    chat_id: config.chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (threadId !== undefined) {
    payload.message_thread_id = threadId;
  }

  const doFetch = opts?.fetchImpl ?? fetch;
  try {
    const response = await doFetch(
      `https://api.telegram.org/bot${encodeURIComponent(config.botToken)}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      console.warn("[alerts/owner-telegram] rechazo de Telegram", {
        topic,
        status: response.status,
      });
      return { sent: false, reason: "http_error", status: response.status };
    }
    const body = (await response.json().catch(() => null)) as { ok?: boolean } | null;
    if (body && body.ok === false) {
      console.warn("[alerts/owner-telegram] Telegram devolvió ok=false", {
        topic,
        status: response.status,
      });
      return { sent: false, reason: "http_error", status: response.status };
    }
    return { sent: true };
  } catch {
    console.warn("[alerts/owner-telegram] no se pudo enviar aviso", { topic });
    return { sent: false, reason: "network_error" };
  }
}

export interface EscalationDigestEntry {
  kindLabel: string;
  title: string;
  actorLabel: string | null;
  amountLabel: string | null;
  elapsedMinutes: number;
  reminderNumber: number;
}

/** Arma un solo mensaje agrupado para el tema Alertas del dueño. */
export function buildEscalationDigestLines(
  entries: EscalationDigestEntry[],
): string[] {
  const count = entries.length;
  const header =
    count === 1
      ? "⏰ <b>1 alerta sin revisar en Caja</b>"
      : `⏰ <b>${count} alertas sin revisar en Caja</b>`;
  const lines = [header, ""];
  entries.forEach((entry, index) => {
    const title = escapeTelegramHtml(clipLine(entry.title, 90));
    const kind = escapeTelegramHtml(entry.kindLabel);
    lines.push(
      `${index + 1}. <b>${kind}</b> — hace ${entry.elapsedMinutes} min (aviso #${entry.reminderNumber})`,
    );
    const meta = [
      entry.actorLabel ? escapeTelegramHtml(clipLine(entry.actorLabel, 60)) : null,
      entry.amountLabel ? escapeTelegramHtml(entry.amountLabel) : null,
    ].filter(Boolean);
    lines.push(`   ${title}${meta.length > 0 ? ` · ${meta.join(" · ")}` : ""}`);
  });
  lines.push("");
  lines.push("Se recuerda cada 10 min hasta que marquen «Revisado» en el panel.");
  return lines;
}
