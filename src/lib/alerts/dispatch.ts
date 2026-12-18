/**
 * Despachador central de alertas (solo servidor, mejor esfuerzo).
 *
 * - Alertas para **Caja** → `public.operational_alerts` (vía `service_role`).
 * - Alertas para **Dueño** → Telegram privado con Temas (`Pagos`, `Entradas`, `Alertas`).
 *
 * Nunca interrumpe ni revierte un cobro, reserva, orden ni check-in.
 * Si `SUPABASE_SERVICE_ROLE_KEY` o `TELEGRAM_OWNER_*` no están configuradas,
 * retorna de inmediato en <1 ms (sin tocar red ni importar `server-only`).
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clipLine,
  escapeTelegramHtml,
  formatManaguaClock,
  isOwnerTelegramConfigured,
  managuaLocalDay,
  sendOwnerTelegram,
} from "./owner-telegram";
import {
  formatNioAlert,
  safePanelTargetPath,
  type OperationalAlertKind,
} from "./types";
import {
  classifyMomentShift,
  getManaguaDateParts,
  rowToShiftSettings,
  shiftLabel,
  type OverlapEventKind,
  type WorkShift,
} from "../trainers/shift-control";

const MAX_DISPATCH_MS = 4_000;
const REPLAY_FRESHNESS_MS = 120_000;

async function getAdminClient(): Promise<SupabaseClient | null> {
  if (typeof window !== "undefined") return null;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return null;
  try {
    const mod = await import("@/lib/supabase/admin");
    return mod.getSupabaseAdminClient();
  } catch {
    return null;
  }
}

async function runSafe(label: string, task: () => Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      task(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, MAX_DISPATCH_MS);
        if (typeof timer === "object" && "unref" in timer) timer.unref();
      }),
    ]);
  } catch {
    console.warn(`[alerts/dispatch] omitido (${label})`);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function actorName(user: { fullName?: string | null; email?: string | null } | null | undefined): string {
  const raw = user?.fullName?.trim() || user?.email?.trim() || "Personal";
  return clipLine(raw, 80);
}

function isFreshTimestamp(iso: string | null | undefined): boolean {
  if (!iso) return true;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return true;
  return Math.abs(Date.now() - ts) <= REPLAY_FRESHNESS_MS;
}

function moneyLabel(amount: number, currency = "NIO"): string {
  if (!Number.isFinite(amount)) return "C$ 0";
  if (currency.toUpperCase() === "USD") {
    return `US$ ${amount.toFixed(2)}`;
  }
  return formatNioAlert(amount);
}

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

function maskContact(phone?: string | null, email?: string | null): string | null {
  const p = phone?.trim();
  if (p) return clipLine(p, 40);
  const e = email?.trim();
  if (e) return clipLine(e, 80);
  return null;
}

/* ============================================================================
 *  MUNDO 3: ALERTAS OPERATIVAS DE CAJA (actividad online, persistentes en DB)
 * ============================================================================ */

interface RecordCajaAlertInput {
  kind: OperationalAlertKind;
  title: string;
  summary?: string;
  actorLabel?: string | null;
  contactHint?: string | null;
  amountNio?: number | null;
  referenceKey?: string | null;
  targetPath: string;
  updateSummaryOnDuplicate?: boolean;
}

async function recordCajaAlert(input: RecordCajaAlertInput): Promise<void> {
  const admin = await getAdminClient();
  if (!admin) return;

  const title = clipLine(input.title, 160);
  if (title.length < 2) return;
  const summary = clipLine(input.summary ?? "", 400);
  const ref = input.referenceKey ? clipLine(input.referenceKey, 160) : null;
  const targetPath = safePanelTargetPath(input.targetPath);
  const amountNio =
    typeof input.amountNio === "number" && Number.isFinite(input.amountNio) && input.amountNio >= 0
      ? Math.round(input.amountNio * 100) / 100
      : null;

  const { error } = await admin.from("operational_alerts").insert({
    kind: input.kind,
    audience: "caja",
    title,
    summary,
    actor_label: input.actorLabel ? clipLine(input.actorLabel, 120) : null,
    contact_hint: input.contactHint ? clipLine(input.contactHint, 120) : null,
    amount_nio: amountNio,
    reference_key: ref,
    target_path: targetPath,
  });

  if (error) {
    // 23505 = ya existe una alerta pendiente con el mismo (kind, reference_key).
    // Para hilos de ARM actualizamos el último resumen sin reiniciar `created_at`
    // ni el reloj de escalación de 10 minutos.
    if (error.code === "23505" && ref && input.updateSummaryOnDuplicate) {
      await admin
        .from("operational_alerts")
        .update({
          title,
          summary,
          ...(input.actorLabel ? { actor_label: clipLine(input.actorLabel, 120) } : {}),
          ...(input.contactHint ? { contact_hint: clipLine(input.contactHint, 120) } : {}),
        })
        .eq("kind", input.kind)
        .eq("reference_key", ref)
        .is("reviewed_at", null);
      return;
    }
    if (error.code !== "23505") {
      console.warn("[alerts/caja] no se pudo guardar alerta", {
        kind: input.kind,
        code: error.code,
      });
    }
  }
}

export async function notifyCajaOrderNew(input: {
  publicId?: string | null;
  fullName: string;
  phone?: string | null;
  totalNio: number;
  planName?: string | null;
  itemCount?: number;
}): Promise<void> {
  await runSafe("caja:order_new", async () => {
    const code = input.publicId?.trim();
    const parts: string[] = [];
    if (input.planName) parts.push(clipLine(input.planName, 80));
    if (input.itemCount && input.itemCount > 0) {
      parts.push(`${input.itemCount} ${input.itemCount === 1 ? "producto" : "productos"}`);
    }
    await recordCajaAlert({
      kind: "order_new",
      title: code ? `Nuevo pedido ${code}` : "Nuevo pedido online",
      summary: parts.length > 0 ? parts.join(" + ") : "Pedido recibido desde la web.",
      actorLabel: input.fullName,
      contactHint: maskContact(input.phone),
      amountNio: input.totalNio,
      referenceKey: code ? `order:${code}:new` : null,
      targetPath: "/panel/ventas/online",
    });
  });
}

export async function notifyCajaOrderPaymentReported(input: {
  publicId: string;
  reference: string;
}): Promise<void> {
  await runSafe("caja:order_payment", async () => {
    const code = input.publicId.trim();
    await recordCajaAlert({
      kind: "order_payment_reported",
      title: `Comprobante informado · ${code}`,
      summary: `Referencia: ${clipLine(input.reference, 80)} — falta verificar y confirmar.`,
      referenceKey: `order:${code}:paid`,
      targetPath: "/panel/ventas/online",
    });
  });
}

export async function notifyCajaTrialLead(input: {
  leadId?: string | null;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  interest?: string | null;
}): Promise<void> {
  await runSafe("caja:trial_lead", async () => {
    const ref = input.leadId
      ? `lead:${input.leadId}`
      : input.phone
        ? `lead:phone:${hashToken(input.phone)}`
        : null;
    await recordCajaAlert({
      kind: "lead_trial",
      title: "Nueva solicitud de prueba / información",
      summary: input.interest
        ? `Interés: ${clipLine(input.interest, 120)}`
        : "Registrado desde la página web.",
      actorLabel: input.fullName,
      contactHint: maskContact(input.phone, input.email),
      referenceKey: ref,
      targetPath: "/panel/operacion?tab=leads",
    });
  });
}

export async function notifyCajaContactMessage(input: {
  name: string;
  phone?: string | null;
  email?: string | null;
  subject?: string | null;
  message: string;
}): Promise<void> {
  await runSafe("caja:contact", async () => {
    const subject = input.subject?.trim();
    await recordCajaAlert({
      kind: "contact_message",
      title: subject && subject !== "info"
        ? `Mensaje de contacto · ${clipLine(subject, 60)}`
        : "Nuevo mensaje de contacto",
      summary: clipLine(input.message, 220),
      actorLabel: input.name,
      contactHint: maskContact(input.phone, input.email),
      targetPath: "/panel/operacion?tab=messages",
    });
  });
}

export async function notifyCajaBookingNew(input: {
  bookingId: string;
  sessionId: string;
  memberName?: string | null;
  memberPhone?: string | null;
}): Promise<void> {
  await runSafe("caja:booking", async () => {
    let classLabel = "Clase grupal";
    const admin = await getAdminClient();
    if (admin) {
      const { data } = await admin
        .from("sessions")
        .select("starts_at, gym_classes(name_es)")
        .eq("id", input.sessionId)
        .maybeSingle();
      if (data) {
        const cls = data.gym_classes as { name_es?: string } | { name_es?: string }[] | null;
        const name = Array.isArray(cls) ? cls[0]?.name_es : cls?.name_es;
        if (name) classLabel = name;
        if (typeof data.starts_at === "string") {
          const dt = new Date(data.starts_at);
          if (Number.isFinite(dt.getTime())) {
            classLabel = `${classLabel} (${formatManaguaClock(dt)})`;
          }
        }
      }
    }
    await recordCajaAlert({
      kind: "booking_new",
      title: "Nueva reserva de clase online",
      summary: clipLine(classLabel, 140),
      actorLabel: input.memberName ?? null,
      contactHint: maskContact(input.memberPhone),
      referenceKey: `booking:${input.bookingId}`,
      targetPath: "/panel/operacion?tab=bookings",
    });
  });
}

export async function notifyCajaArmChat(input: {
  token: string;
  isMember: boolean;
  fullName?: string | null;
  phone?: string | null;
  text: string;
  capturedLead?: boolean;
}): Promise<void> {
  await runSafe("caja:arm", async () => {
    const title = input.isMember
      ? "Mensaje de socio en chat ARM"
      : input.capturedLead
        ? "Nuevo contacto captado en chat ARM"
        : "Nueva consulta en chat ARM";
    await recordCajaAlert({
      kind: "arm_chat",
      title,
      summary: clipLine(input.text, 220),
      actorLabel: input.fullName?.trim() || (input.isMember ? "Socio" : "Visitante"),
      contactHint: maskContact(input.phone),
      referenceKey: `arm:${hashToken(input.token)}`,
      targetPath: "/panel/operacion?tab=arm",
      updateSummaryOnDuplicate: true,
    });
  });
}

/** Marca como revisadas las alertas pendientes de una orden recién confirmada. */
export async function resolveCajaOrderAlerts(input: {
  publicId: string;
  userId: string;
  userName: string;
}): Promise<void> {
  await runSafe("caja:resolve_order", async () => {
    const admin = await getAdminClient();
    if (!admin) return;
    const code = input.publicId.trim();
    if (!code) return;
    const { data } = await admin
      .from("operational_alerts")
      .select("id, created_at")
      .in("reference_key", [`order:${code}:new`, `order:${code}:paid`])
      .is("reviewed_at", null);
    if (!data || data.length === 0) return;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    await Promise.all(
      data.map((row) => {
        const createdMs = Date.parse(String(row.created_at ?? ""));
        const seconds = Number.isFinite(createdMs)
          ? Math.max(0, Math.floor((nowMs - createdMs) / 1000))
          : 0;
        return admin
          .from("operational_alerts")
          .update({
            reviewed_at: nowIso,
            reviewed_by: input.userId,
            reviewed_by_name: clipLine(input.userName, 120),
            response_seconds: seconds,
          })
          .eq("id", row.id)
          .is("reviewed_at", null);
      }),
    );
  });
}

/* ============================================================================
 *  MUNDO 2: TELEGRAM PRIVADO DEL DUEÑO (Temas: Pagos / Entradas / Alertas)
 * ============================================================================ */

async function lookupClientSummary(
  admin: SupabaseClient | null,
  clientId: string | null | undefined,
): Promise<{ label: string; planName: string | null } | null> {
  if (!admin || !clientId) return null;
  const { data } = await admin
    .from("gym_clients")
    .select("full_name, client_number, plan_id, plans(name_es)")
    .eq("id", clientId)
    .maybeSingle();
  if (!data) return null;
  const num = data.client_number ? ` (#${data.client_number})` : "";
  const label = `${clipLine(String(data.full_name ?? "Socio"), 70)}${num}`;
  const planRel = data.plans as { name_es?: string } | { name_es?: string }[] | null;
  const planName = (Array.isArray(planRel) ? planRel[0]?.name_es : planRel?.name_es) ?? null;
  return { label, planName };
}

async function countTodayCheckIns(admin: SupabaseClient | null): Promise<number | null> {
  if (!admin) return null;
  const { count, error } = await admin
    .from("client_visits")
    .select("id", { count: "exact", head: true })
    .eq("local_day", managuaLocalDay());
  if (error || typeof count !== "number") return null;
  return count;
}

async function lookupProductName(
  admin: SupabaseClient | null,
  productId: string | null | undefined,
): Promise<string | null> {
  if (!admin || !productId) return null;
  const { data } = await admin
    .from("products")
    .select("name")
    .eq("id", productId)
    .maybeSingle();
  return typeof data?.name === "string" ? clipLine(data.name, 80) : null;
}

export async function notifyOwnerCheckIn(input: {
  clientId: string;
  source: "manual" | "qr";
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  const telegramReady = isOwnerTelegramConfigured();
  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  if (!telegramReady && !hasServiceRole) return;
  await runSafe("owner:check_in", async () => {
    const admin = await getAdminClient();
    const [client, count] = await Promise.all([
      lookupClientSummary(admin, input.clientId),
      telegramReady ? countTodayCheckIns(admin) : Promise.resolve(null),
    ]);
    const tasks: Array<Promise<unknown>> = [];
    if (telegramReady) {
      const countTag = count !== null ? ` (#${count} hoy)` : "";
      const method = input.source === "qr" ? "QR" : "Manual";
      const planLine = client?.planName
        ? `Plan: ${escapeTelegramHtml(client.planName)} (sin cobro en esta entrada)`
        : "Plan: Sin plan asignado (revisar en caja)";
      tasks.push(
        sendOwnerTelegram("entradas", [
          `🟢 <b>Entrada registrada${countTag}</b>`,
          `Socio: <b>${escapeTelegramHtml(client?.label ?? "Cliente con ficha")}</b>`,
          planLine,
          `Método: ${method} · ${formatManaguaClock()}`,
          `Registró: ${escapeTelegramHtml(actorName(input.actor))}`,
        ]),
      );
    }
    if (admin) {
      tasks.push(
        recordPersonalTrainingCheckInOverlap(
          admin,
          input.clientId,
          client?.label ?? null,
        ),
      );
    }
    await Promise.all(tasks);
  });
}

export async function notifyOwnerWalkInPass(input: {
  amount: number;
  currency?: string;
  method: string;
  concept: string;
  visitorName?: string | null;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:walk_in", async () => {
    const admin = await getAdminClient();
    const count = await countTodayCheckIns(admin);
    const clock = formatManaguaClock();
    const who = actorName(input.actor);
    const visitor = input.visitorName?.trim()
      ? clipLine(input.visitorName, 70)
      : "Visitante sin ficha";
    const amount = moneyLabel(input.amount, input.currency);
    await Promise.all([
      sendOwnerTelegram("pagos", [
        `💵 <b>Pase del día cobrado: ${escapeTelegramHtml(amount)}</b>`,
        `Visitante: ${escapeTelegramHtml(visitor)}`,
        `Concepto: ${escapeTelegramHtml(clipLine(input.concept, 120))}`,
        `Método: ${escapeTelegramHtml(input.method)} · ${clock}`,
        `Registró: ${escapeTelegramHtml(who)}`,
      ]),
      sendOwnerTelegram("entradas", [
        "🎟️ <b>Entrada pase del día (sin ficha)</b>",
        `Visitante: <b>${escapeTelegramHtml(visitor)}</b> · ${escapeTelegramHtml(amount)}`,
        count !== null ? `Socios con ficha hoy: ${count} · + este pase del día` : null,
        `Hora: ${clock} · Registró: ${escapeTelegramHtml(who)}`,
      ]),
    ]);
  });
}

export async function notifyOwnerClassAttendance(input: {
  bookingId: string;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:class_attendance", async () => {
    const admin = await getAdminClient();
    let memberLabel = "Socio";
    let classLabel = "Clase grupal";
    if (admin) {
      const { data } = await admin
        .from("bookings")
        .select("profiles(full_name), sessions(gym_classes(name_es))")
        .eq("id", input.bookingId)
        .maybeSingle();
      if (data) {
        const prof = data.profiles as { full_name?: string } | { full_name?: string }[] | null;
        const pName = Array.isArray(prof) ? prof[0]?.full_name : prof?.full_name;
        if (pName) memberLabel = clipLine(pName, 70);
        const sess = data.sessions as
          | { gym_classes?: { name_es?: string } | { name_es?: string }[] | null }
          | { gym_classes?: { name_es?: string } | { name_es?: string }[] | null }[]
          | null;
        const sObj = Array.isArray(sess) ? sess[0] : sess;
        const cls = sObj?.gym_classes;
        const cName = Array.isArray(cls) ? cls[0]?.name_es : cls?.name_es;
        if (cName) classLabel = clipLine(cName, 70);
      }
    }
    await sendOwnerTelegram("entradas", [
      "🏋️ <b>Asistencia a clase marcada</b>",
      `Socio: <b>${escapeTelegramHtml(memberLabel)}</b>`,
      `Clase: ${escapeTelegramHtml(classLabel)}`,
      `Hora: ${formatManaguaClock()} · Registró: ${escapeTelegramHtml(actorName(input.actor))}`,
    ]);
  });
}

export async function notifyOwnerPayment(input: {
  heading?: string;
  amount: number;
  currency?: string;
  method: string;
  concept: string;
  clientId?: string | null;
  clientLabel?: string | null;
  extraLines?: string[];
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:payment", async () => {
    const admin = await getAdminClient();
    const client =
      input.clientLabel ??
      (await lookupClientSummary(admin, input.clientId))?.label ??
      "Sin ficha / particular";
    const heading = input.heading ?? "Cobro registrado";
    await sendOwnerTelegram("pagos", [
      `💵 <b>${escapeTelegramHtml(heading)}: ${escapeTelegramHtml(moneyLabel(input.amount, input.currency))}</b>`,
      `Cliente: ${escapeTelegramHtml(clipLine(client, 80))}`,
      `Concepto: ${escapeTelegramHtml(clipLine(input.concept, 140))}`,
      `Método: ${escapeTelegramHtml(input.method)} · ${formatManaguaClock()}`,
      ...(input.extraLines ?? []).map((line) => escapeTelegramHtml(clipLine(line, 140))),
      `Registró: ${escapeTelegramHtml(actorName(input.actor))}`,
    ]);
  });
}

export async function notifyOwnerExpense(input: {
  heading?: string;
  amount: number;
  currency?: string;
  method: string;
  concept: string;
  category?: string | null;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:expense", async () => {
    const heading = input.heading ?? "Gasto registrado";
    await sendOwnerTelegram("pagos", [
      `💸 <b>${escapeTelegramHtml(heading)}: -${escapeTelegramHtml(moneyLabel(input.amount, input.currency))}</b>`,
      `Concepto: ${escapeTelegramHtml(clipLine(input.concept, 140))}`,
      input.category ? `Categoría: ${escapeTelegramHtml(input.category)}` : null,
      `Método: ${escapeTelegramHtml(input.method)} · ${formatManaguaClock()}`,
      `Registró: ${escapeTelegramHtml(actorName(input.actor))}`,
    ]);
  });
}

export async function notifyOwnerProductSale(input: {
  productId: string;
  qty: number;
  totalNio: number;
  method: string;
  clientId?: string | null;
  customerName?: string | null;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:product_sale", async () => {
    const admin = await getAdminClient();
    const [productName, client] = await Promise.all([
      lookupProductName(admin, input.productId),
      lookupClientSummary(admin, input.clientId),
    ]);
    const buyer =
      client?.label ??
      (input.customerName?.trim()
        ? `${clipLine(input.customerName, 60)} (particular)`
        : "Venta particular (sin ficha)");
    await sendOwnerTelegram("pagos", [
      `🛍️ <b>Venta de producto: ${escapeTelegramHtml(formatNioAlert(input.totalNio))}</b>`,
      `Producto: ${escapeTelegramHtml(productName ?? "Producto")} × ${input.qty}`,
      `Cliente: ${escapeTelegramHtml(buyer)}`,
      `Método: ${escapeTelegramHtml(input.method)} · ${formatManaguaClock()}`,
      `Registró: ${escapeTelegramHtml(actorName(input.actor))}`,
    ]);
  });
}

export async function notifyOwnerDebtCharge(input: {
  kind: "charge" | "opening";
  amount?: number | null;
  currency?: string | null;
  concept: string;
  clientId: string;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:debt_charge", async () => {
    const admin = await getAdminClient();
    const client = (await lookupClientSummary(admin, input.clientId))?.label ?? "Socio";
    const title =
      input.kind === "opening"
        ? "Saldo inicial de deuda registrado"
        : `Cargo a deuda: ${moneyLabel(input.amount ?? 0, input.currency ?? "NIO")}`;
    await sendOwnerTelegram("pagos", [
      `🧾 <b>${escapeTelegramHtml(title)}</b>`,
      `Cliente: ${escapeTelegramHtml(client)}`,
      `Concepto: ${escapeTelegramHtml(clipLine(input.concept, 140))}`,
      `Hora: ${formatManaguaClock()} · Registró: ${escapeTelegramHtml(actorName(input.actor))}`,
    ]);
  });
}

export async function notifyOwnerCashOpen(input: {
  openedAt: string;
  openedByName?: string | null;
  openingNio: number;
  notes?: string | null;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured() || !isFreshTimestamp(input.openedAt)) return;
  await runSafe("owner:cash_open", async () => {
    const who = input.openedByName?.trim() || actorName(input.actor);
    await sendOwnerTelegram("alertas", [
      "🔓 <b>Turno de caja abierto</b>",
      `Cajero: <b>${escapeTelegramHtml(clipLine(who, 80))}</b>`,
      `Fondo inicial: ${escapeTelegramHtml(formatNioAlert(input.openingNio))}`,
      input.notes?.trim() ? `Notas: ${escapeTelegramHtml(clipLine(input.notes, 160))}` : null,
      `Hora: ${formatManaguaClock()}`,
    ]);
  });
}

export async function notifyOwnerCashClose(input: {
  closedAt: string | null;
  closedByName?: string | null;
  openedByName?: string | null;
  openingNio: number;
  expectedNio: number;
  countedNio: number | null;
  differenceNio: number | null;
  closeNotes?: string | null;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured() || !isFreshTimestamp(input.closedAt)) return;
  await runSafe("owner:cash_close", async () => {
    const diff = input.differenceNio ?? 0;
    const absDiff = formatNioAlert(Math.abs(diff));
    const header =
      diff < -0.005
        ? `🚨 <b>CIERRE CON FALTANTE: -${escapeTelegramHtml(absDiff)}</b>`
        : diff > 0.005
          ? `⚠️ <b>CIERRE CON SOBRANTE: +${escapeTelegramHtml(absDiff)}</b>`
          : "✅ <b>Cierre de caja cuadrado</b>";
    const who = input.closedByName?.trim() || input.openedByName?.trim() || actorName(input.actor);
    const diffText =
      diff < -0.005 ? `-${absDiff} (faltante)` : diff > 0.005 ? `+${absDiff} (sobrante)` : "C$ 0 (exacto)";
    await sendOwnerTelegram("alertas", [
      header,
      `Cajero: <b>${escapeTelegramHtml(clipLine(who, 80))}</b>`,
      `Apertura: ${escapeTelegramHtml(formatNioAlert(input.openingNio))}`,
      `Esperado: ${escapeTelegramHtml(formatNioAlert(input.expectedNio))}`,
      `Contado: ${escapeTelegramHtml(formatNioAlert(input.countedNio ?? 0))}`,
      `Diferencia: <b>${escapeTelegramHtml(diffText)}</b>`,
      input.closeNotes?.trim()
        ? `Notas: ${escapeTelegramHtml(clipLine(input.closeNotes, 200))}`
        : null,
      `Hora: ${formatManaguaClock()}`,
    ]);
  });
}

export async function notifyOwnerCashApprove(input: {
  sessionId: string;
  actor?: { fullName?: string | null; email?: string | null } | null;
}): Promise<void> {
  if (!isOwnerTelegramConfigured()) return;
  await runSafe("owner:cash_approve", async () => {
    await sendOwnerTelegram("alertas", [
      "☑️ <b>Cierre de caja aprobado</b>",
      `Aprobó: <b>${escapeTelegramHtml(actorName(input.actor))}</b>`,
      `Sesión: ${escapeTelegramHtml(input.sessionId.slice(0, 8))}`,
      `Hora: ${formatManaguaClock()}`,
    ]);
  });
}

export async function notifyOwnerVoid(input: {
  amount: number;
  currency: string;
  originalConcept: string;
  reason: string;
  accountName: string;
  accountBefore: number;
  accountAfter: number;
  actorName: string;
  occurredAt: string;
  stockRestored?: { name: string; qty: number }[];
}): Promise<void> {
  if (!isOwnerTelegramConfigured() || !isFreshTimestamp(input.occurredAt)) return;
  await runSafe("owner:void", async () => {
    const stockSummary =
      input.stockRestored && input.stockRestored.length > 0
        ? `Stock devuelto: ${input.stockRestored.map((s) => `${s.name} × ${s.qty}`).join(", ")}`
        : null;
    await sendOwnerTelegram("alertas", [
      `🚫 <b>Comprobante anulado: ${escapeTelegramHtml(moneyLabel(input.amount, input.currency))}</b>`,
      `Concepto: ${escapeTelegramHtml(clipLine(input.originalConcept, 140))}`,
      `Motivo: ${escapeTelegramHtml(clipLine(input.reason, 200))}`,
      `Cuenta: ${escapeTelegramHtml(input.accountName)} (${escapeTelegramHtml(moneyLabel(input.accountBefore, input.currency))} → ${escapeTelegramHtml(moneyLabel(input.accountAfter, input.currency))})`,
      stockSummary ? escapeTelegramHtml(clipLine(stockSummary, 160)) : null,
      `Realizó: <b>${escapeTelegramHtml(clipLine(input.actorName, 80))}</b> · ${formatManaguaClock()}`,
    ]);
  });
}

/* ============================================================================
 *  CONTROL DE TURNOS DE ENTRENAMIENTO PERSONAL (silencioso en Caja)
 * ============================================================================ */

async function loadShiftSettingsAdmin(admin: SupabaseClient) {
  const { data } = await admin
    .from("trainer_shift_settings")
    .select("morning_start, morning_end, evening_start, evening_end, apply_saturdays")
    .eq("id", 1)
    .maybeSingle();
  return rowToShiftSettings(data as Record<string, unknown> | null);
}

async function hasTrainerExceptionOnDay(
  admin: SupabaseClient,
  trainerId: string,
  localDay: string,
): Promise<boolean> {
  const { data } = await admin
    .from("trainer_shift_exceptions")
    .select("id")
    .eq("trainer_id", trainerId)
    .eq("exception_date", localDay)
    .maybeSingle();
  return Boolean(data?.id);
}

async function countMonthlyOverlaps(
  admin: SupabaseClient,
  trainerId: string,
  clientId: string,
  monthStart: string,
  kind?: OverlapEventKind,
): Promise<number | null> {
  let query = admin
    .from("personal_training_overlap_events")
    .select("id", { count: "exact", head: true })
    .eq("trainer_id", trainerId)
    .eq("client_id", clientId)
    .gte("local_day", monthStart);
  if (kind) {
    query = query.eq("event_kind", kind);
  }
  const { count, error } = await query;
  return !error && typeof count === "number" ? count : null;
}

async function recordPersonalTrainingCheckInOverlap(
  admin: SupabaseClient,
  clientId: string,
  clientLabelHint: string | null,
): Promise<void> {
  const now = new Date();
  const [ptRes, settings] = await Promise.all([
    admin
      .from("client_personal_training")
      .select("trainer_id, service_active, trainer:profiles!trainer_id(full_name)")
      .eq("client_id", clientId)
      .eq("service_active", true)
      .maybeSingle(),
    loadShiftSettingsAdmin(admin),
  ]);
  const pt = ptRes.data as
    | { trainer_id?: string; trainer?: { full_name?: string | null } | { full_name?: string | null }[] | null }
    | null;
  if (!pt?.trainer_id) return;

  const detected = classifyMomentShift(now, settings);
  if (!detected) return;

  const { localDay, localTime } = getManaguaDateParts(now);
  const trainerId = pt.trainer_id;

  const [accessRes, shiftRes, isExcepted] = await Promise.all([
    admin
      .from("trainer_client_access")
      .select("id")
      .eq("trainer_id", trainerId)
      .eq("client_id", clientId)
      .eq("status", "approved")
      .maybeSingle(),
    admin
      .from("trainer_work_shifts")
      .select("usual_shift")
      .eq("trainer_id", trainerId)
      .maybeSingle(),
    hasTrainerExceptionOnDay(admin, trainerId, localDay),
  ]);
  if (!accessRes.data?.id || isExcepted) return;

  const trainerShift: WorkShift = shiftRes.data?.usual_shift === "evening" ? "evening" : "morning";
  if (trainerShift !== detected) return;

  const { error: insertErr } = await admin
    .from("personal_training_overlap_events")
    .insert({
      event_kind: "check_in",
      trainer_id: trainerId,
      client_id: clientId,
      local_day: localDay,
      local_time: localTime,
      trainer_shift: trainerShift,
      detected_shift: detected,
      detail: "Entrada en acceso general",
    });

  // 23505 = ya se registró esta coincidencia hoy (evita duplicar avisos).
  if (insertErr) {
    if (insertErr.code !== "23505") {
      console.warn("[alerts/shift-overlap] no se pudo guardar check-in", {
        code: insertErr.code,
      });
    }
    return;
  }

  if (!isOwnerTelegramConfigured()) return;

  const monthStart = `${localDay.slice(0, 7)}-01`;
  const [monthlyCount, clientSummary] = await Promise.all([
    countMonthlyOverlaps(admin, trainerId, clientId, monthStart, "check_in"),
    clientLabelHint ? Promise.resolve({ label: clientLabelHint }) : lookupClientSummary(admin, clientId),
  ]);
  const trainerRel = pt.trainer;
  const trainerName = clipLine(
    (Array.isArray(trainerRel) ? trainerRel[0]?.full_name : trainerRel?.full_name) || "Entrenador",
    70,
  );
  const clientName = clipLine(clientSummary?.label || "Socio personalizado", 70);
  const countLine =
    monthlyCount !== null
      ? `Entrada permitida en acceso general. (${monthlyCount}.ª coincidencia este mes)`
      : "Entrada permitida en acceso general.";

  await sendOwnerTelegram("alertas", [
    `ℹ️ <b>Coincidencia de turno · ${escapeTelegramHtml(formatManaguaClock(now))}</b>`,
    `<b>${escapeTelegramHtml(clientName)}</b> (personalizado de <b>${escapeTelegramHtml(trainerName)}</b>) entró durante el turno laboral de ${escapeTelegramHtml(trainerName)} (${shiftLabel(trainerShift)}).`,
    countLine,
  ]);
}

const EDIT_ACTION_META: Record<
  "routine" | "goal" | "measurement",
  { kind: OverlapEventKind; verb: string }
> = {
  routine: { kind: "edit_routine", verb: "editó la rutina personalizada de" },
  goal: { kind: "edit_goal", verb: "actualizó la meta de" },
  measurement: { kind: "edit_measurement", verb: "registró medidas de" },
};

/**
 * Opción B: permite que el entrenador guarde la ficha de un socio personalizado,
 * pero si lo hace dentro de su propio turno laboral (sin excepción), deja registro
 * y envía un aviso neutral al tema `Alertas` del dueño.
 */
export async function notifyOwnerPersonalTrainingEdit(input: {
  trainerId: string;
  trainerName: string;
  clientId: string;
  action: "routine" | "goal" | "measurement";
  detail?: string;
}): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return;
  await runSafe("owner:pt_edit_overlap", async () => {
    const admin = await getAdminClient();
    if (!admin) return;
    const now = new Date();
    const [ptRes, settings] = await Promise.all([
      admin
        .from("client_personal_training")
        .select("trainer_id, service_active")
        .eq("client_id", input.clientId)
        .eq("trainer_id", input.trainerId)
        .eq("service_active", true)
        .maybeSingle(),
      loadShiftSettingsAdmin(admin),
    ]);
    if (!ptRes.data?.trainer_id) return;

    const detected = classifyMomentShift(now, settings);
    if (!detected) return;

    const { localDay, localTime } = getManaguaDateParts(now);
    const [shiftRes, isExcepted] = await Promise.all([
      admin
        .from("trainer_work_shifts")
        .select("usual_shift")
        .eq("trainer_id", input.trainerId)
        .maybeSingle(),
      hasTrainerExceptionOnDay(admin, input.trainerId, localDay),
    ]);
    if (isExcepted) return;

    const trainerShift: WorkShift = shiftRes.data?.usual_shift === "evening" ? "evening" : "morning";
    if (trainerShift !== detected) return;

    const meta = EDIT_ACTION_META[input.action];
    const cleanDetail = input.detail ? clipLine(input.detail, 120) : "";

    const { error: insertErr } = await admin
      .from("personal_training_overlap_events")
      .insert({
        event_kind: meta.kind,
        trainer_id: input.trainerId,
        client_id: input.clientId,
        local_day: localDay,
        local_time: localTime,
        trainer_shift: trainerShift,
        detected_shift: detected,
        detail: cleanDetail,
      });
    if (insertErr) {
      console.warn("[alerts/shift-overlap] no se pudo guardar edición", {
        code: insertErr.code,
      });
      return;
    }

    if (!isOwnerTelegramConfigured()) return;

    const clientSummary = await lookupClientSummary(admin, input.clientId);
    const trainerName = clipLine(input.trainerName || "Entrenador", 70);
    const clientName = clipLine(clientSummary?.label || "Socio personalizado", 70);

    await sendOwnerTelegram("alertas", [
      `ℹ️ <b>Edición en turno laboral · ${escapeTelegramHtml(formatManaguaClock(now))}</b>`,
      `<b>${escapeTelegramHtml(trainerName)}</b> ${meta.verb} <b>${escapeTelegramHtml(clientName)}</b> durante su turno laboral (${shiftLabel(trainerShift)}).`,
      cleanDetail ? `Detalle: ${escapeTelegramHtml(cleanDetail)}` : null,
      "Cambio guardado (el servicio personal corresponde al turno contrario).",
    ]);
  });
}
