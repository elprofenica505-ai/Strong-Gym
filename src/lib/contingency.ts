/**
 * Libreta local de contingencia (sin internet / sin energía).
 *
 * Guarda anotaciones temporales en `localStorage` del propio navegador para
 * que recepción no frene la fila cuando se corta la conexión. NO cobra, NO
 * descuenta stock ni toca la base de datos: cuando vuelve la señal, el equipo
 * pasa cada fila al panel real (Clientes / Caja / Ventas) y la marca como
 * conciliada.
 */

export const CONTINGENCY_STORAGE_KEY = "strong_gym_contingency_v1";
export const CONTINGENCY_CHANGE_EVENT = "strong-gym:contingency-changed";
export const MAX_CONTINGENCY_ENTRIES = 200;
export const MAX_CONTINGENCY_AMOUNT = 1_000_000;

export const CONTINGENCY_KINDS = [
  "entrada",
  "plan",
  "producto",
  "otro",
] as const;

export type ContingencyKind = (typeof CONTINGENCY_KINDS)[number];

export interface ContingencyEntry {
  id: string;
  /** Hora legible HH:mm en huso horario de Nicaragua (America/Managua). */
  time: string;
  createdAt: string;
  clientName: string;
  kind: ContingencyKind;
  detail: string;
  /** Monto recibido en córdobas (NIO). Sólo córdobas. */
  amountNio: number;
  note: string;
  reconciled: boolean;
}

export interface ContingencyInput {
  clientName: string;
  kind: ContingencyKind;
  detail?: string;
  amountNio?: number | string;
  note?: string;
  time?: string;
}

export interface ContingencySummary {
  total: number;
  pending: number;
  reconciled: number;
  totalNio: number;
  pendingNio: number;
}

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS_RE, "").trim().slice(0, maxLen);
}

function isKind(value: unknown): value is ContingencyKind {
  return (
    typeof value === "string" &&
    (CONTINGENCY_KINDS as readonly string[]).includes(value)
  );
}

export function roundNio(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatManaguaTime(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Managua",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
    const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
    return `${hour === "24" ? "00" : hour}:${minute}`;
  } catch {
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
}

export function parseAmountNio(raw: unknown): number | null {
  if (raw === "" || raw === null || raw === undefined) return 0;
  const normalized =
    typeof raw === "string" ? raw.trim().replace(/,/g, ".") : raw;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0 || num > MAX_CONTINGENCY_AMOUNT) {
    return null;
  }
  return roundNio(num);
}

function generateId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createContingencyEntry(
  input: ContingencyInput,
  now: Date = new Date(),
): { ok: true; entry: ContingencyEntry } | { ok: false; error: "name" | "amount" } {
  const clientName = cleanText(input.clientName, 120);
  if (clientName.length < 2) {
    return { ok: false, error: "name" };
  }
  const amountNio = parseAmountNio(input.amountNio);
  if (amountNio === null) {
    return { ok: false, error: "amount" };
  }
  const timeRaw = cleanText(input.time, 16);
  const time = /^\d{2}:\d{2}$/.test(timeRaw) ? timeRaw : formatManaguaTime(now);
  return {
    ok: true,
    entry: {
      id: generateId(),
      time,
      createdAt: now.toISOString(),
      clientName,
      kind: isKind(input.kind) ? input.kind : "otro",
      detail: cleanText(input.detail, 160),
      amountNio,
      note: cleanText(input.note, 240),
      reconciled: false,
    },
  };
}

export function parseContingencyEntries(raw: string | null): ContingencyEntry[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const result: ContingencyEntry[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (result.length >= MAX_CONTINGENCY_ENTRIES) break;
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = cleanText(row.id, 80);
    const clientName = cleanText(row.clientName, 120);
    const amountNio = parseAmountNio(row.amountNio);
    if (!id || seen.has(id) || clientName.length < 1 || amountNio === null) {
      continue;
    }
    seen.add(id);
    const timeRaw = cleanText(row.time, 16);
    const createdAtRaw = cleanText(row.createdAt, 40);
    const createdAt = Number.isNaN(Date.parse(createdAtRaw))
      ? new Date(0).toISOString()
      : createdAtRaw;
    result.push({
      id,
      time: /^\d{2}:\d{2}$/.test(timeRaw) ? timeRaw : "--:--",
      createdAt,
      clientName,
      kind: isKind(row.kind) ? row.kind : "otro",
      detail: cleanText(row.detail, 160),
      amountNio,
      note: cleanText(row.note, 240),
      reconciled: row.reconciled === true,
    });
  }
  return result;
}

export function summarizeContingency(
  entries: readonly ContingencyEntry[],
): ContingencySummary {
  let pending = 0;
  let totalNio = 0;
  let pendingNio = 0;
  for (const entry of entries) {
    totalNio += entry.amountNio;
    if (!entry.reconciled) {
      pending += 1;
      pendingNio += entry.amountNio;
    }
  }
  return {
    total: entries.length,
    pending,
    reconciled: entries.length - pending,
    totalNio: roundNio(totalNio),
    pendingNio: roundNio(pendingNio),
  };
}

const KIND_LABELS: Record<"es" | "en", Record<ContingencyKind, string>> = {
  es: {
    entrada: "Entrada",
    plan: "Plan / membresía",
    producto: "Producto",
    otro: "Otro",
  },
  en: {
    entrada: "Check-in",
    plan: "Plan / membership",
    producto: "Product",
    otro: "Other",
  },
};

export function contingencyKindLabel(
  kind: ContingencyKind,
  locale: "es" | "en",
): string {
  return KIND_LABELS[locale][kind] ?? KIND_LABELS[locale].otro;
}

/** Escapa RFC-4180 y neutraliza inyección de fórmulas al abrir en Excel. */
function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function contingencyToCsv(
  entries: readonly ContingencyEntry[],
  locale: "es" | "en" = "es",
): string {
  const header =
    locale === "en"
      ? ["Time", "Client", "Type", "Detail", "Amount (NIO)", "Note", "Entered in system"]
      : ["Hora", "Cliente", "Tipo", "Detalle", "Monto (C$)", "Nota", "Pasado al sistema"];
  const lines = [header.map(csvCell).join(",")];
  for (const entry of entries) {
    lines.push(
      [
        entry.time,
        entry.clientName,
        contingencyKindLabel(entry.kind, locale),
        entry.detail,
        entry.amountNio.toFixed(2),
        entry.note,
        entry.reconciled
          ? locale === "en"
            ? "Yes"
            : "Sí"
          : locale === "en"
            ? "No"
            : "No",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

// --- Snapshots estables para React `useSyncExternalStore` ---

const EMPTY_ENTRIES: ContingencyEntry[] = [];
let cachedRaw: string | null | undefined;
let cachedEntries: ContingencyEntry[] = EMPTY_ENTRIES;

export function getContingencyServerSnapshot(): ContingencyEntry[] {
  return EMPTY_ENTRIES;
}

export function getContingencySnapshot(): ContingencyEntry[] {
  if (typeof window === "undefined") return EMPTY_ENTRIES;
  try {
    const raw = window.localStorage.getItem(CONTINGENCY_STORAGE_KEY);
    if (raw === cachedRaw) return cachedEntries;
    cachedRaw = raw;
    cachedEntries = parseContingencyEntries(raw);
    return cachedEntries;
  } catch {
    return EMPTY_ENTRIES;
  }
}

export function saveContingencyEntries(
  entries: readonly ContingencyEntry[],
  storage?: Pick<Storage, "setItem">,
): boolean {
  const trimmed = entries.slice(0, MAX_CONTINGENCY_ENTRIES);
  const serialized = JSON.stringify(trimmed);
  try {
    const target =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return false;
    target.setItem(CONTINGENCY_STORAGE_KEY, serialized);
    if (!storage) {
      cachedRaw = serialized;
      cachedEntries = [...trimmed];
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(CONTINGENCY_CHANGE_EVENT));
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function subscribeContingency(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONTINGENCY_STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  const onCustom = () => {
    cachedRaw = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CONTINGENCY_CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CONTINGENCY_CHANGE_EVENT, onCustom);
  };
}
