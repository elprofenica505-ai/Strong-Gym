/**
 * API pública del asistente ARM (web pública, widget).
 *
 * GET  → estado del hilo del visitante (marcado como leído si lo pide).
 * POST → una pregunta del visitante: valida, tasa, captura progresiva de
 *        contacto (nombre + teléfono → lead, vía RPCs de 00101) y responde
 *        con el cerebro local. Nunca expone PII de terceros ni precios
 *        inventados.
 *
 * Seguridad (00101): token anónimo por sesión (uuid en sessionStorage),
 * canal apagado por defecto, rate limit por IP en la base + freno por
 * token dentro del RPC, honeypot anti-bots y misma-origin.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { clientIp, isHoneypotFilled } from "@/lib/antispam";
import {
  checkRateLimit,
  rateLimitHeaders,
  WRITE_RULES,
} from "@/lib/security/rate-limit";
import { sameOrigin } from "@/lib/security/same-origin";
import { responderArm } from "@/lib/arm/brain";
import { notifyCajaArmChat } from "@/lib/alerts/dispatch";
import {
  cargarAjustes,
  cargarConocimiento,
  cargarDatosPublicos,
  DEMO_AJUSTES,
  DEMO_CONOCIMIENTO,
  DEMO_DATOS_PUBLICOS,
  type ArmLocale,
} from "@/lib/arm/knowledge";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const armSchema = z.object({
  token: z.string().regex(UUID_RE, "token"),
  text: z.string().trim().min(1, "text").max(1000, "text"),
  locale: z.enum(["es", "en"]).optional().default("es"),
  /** Campo trampa: si viene completo, es un bot. */
  website: z.string().max(500).optional().nullable(),
});

function localeDe(raw: string | null): ArmLocale {
  return raw === "en" ? "en" : "es";
}

type Db = NonNullable<Awaited<ReturnType<typeof getSupabaseServerClient>>>;

interface Historial {
  contacto: {
    full_name: string | null;
    phone: string | null;
    socio: boolean;
    status: string;
  };
  mensajes: { role: string; text: string; created_at: string }[];
}

async function canalAbierto(db: Db) {
  const { data } = await db
    .from("arm_channels")
    .select("enabled")
    .eq("channel", "interno")
    .maybeSingle<{ enabled: boolean }>();
  return data?.enabled === true;
}

async function historial(db: Db, token: string): Promise<Historial | null> {
  const { data, error } = await db.rpc("arm_historial", { p_token: token });
  if (error || !data) return null;
  return data as Historial;
}

export async function GET(request: Request) {
  try {
    if (!isSupabaseConfigured) {
      // Modo demo (sin Supabase): el widget se monta con la semilla local
      // para poder verlo y probarlo; no se lee ni escribe nada.
      const demoLocale = localeDe(
        new URL(request.url).searchParams.get("locale"),
      );
      return NextResponse.json({
        enabled: true,
        assistantName: DEMO_AJUSTES.assistant_name,
        welcome:
          demoLocale === "en"
            ? DEMO_AJUSTES.welcome_en
            : DEMO_AJUSTES.welcome_es,
        mensajes: [],
        demo: true,
      });
    }
    const db = await getSupabaseServerClient();
    if (!db) {
      return NextResponse.json({ enabled: false, mensajes: [] });
    }

    const url = new URL(request.url);
    const token = url.searchParams.get("token") ?? "";
    if (!UUID_RE.test(token)) {
      return NextResponse.json({ error: "TOKEN_INVALIDO" }, { status: 400 });
    }
    if (!(await canalAbierto(db))) {
      return NextResponse.json({ enabled: false, mensajes: [] });
    }

    const hist = await historial(db, token);
    if (url.searchParams.get("leer") === "1" && hist) {
      await db.rpc("arm_marcar_leida_visitante", { p_token: token });
    }

    const ajustes = await cargarAjustes(db);
    const locale = localeDe(url.searchParams.get("locale"));

    return NextResponse.json({
      enabled: true,
      assistantName: ajustes?.assistant_name ?? "Asistente",
      welcome:
        ajustes === null
          ? null
          : locale === "en"
            ? ajustes.welcome_en
            : ajustes.welcome_es,
      mensajes: (hist?.mensajes ?? [])
        .slice()
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((m) => ({ role: m.role, text: m.text })),
      contacto: hist?.contacto ?? { full_name: null, phone: null, socio: false },
    });
  } catch (e) {
    console.error("ARM GET error", e);
    return NextResponse.json({ error: "ARM_INDISPONIBLE" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      return NextResponse.json({ error: "ORIGIN" }, { status: 403 });
    }

    const parsed = armSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "TOKEN_INVALIDO" }, { status: 400 });
    }
    const { token, text, locale, website } = parsed.data;

    // Honeypot: los bots rellenan el campo oculto → respuesta falsa, sin
    // escribir nada en la base.
    if (isHoneypotFilled(website)) {
      return NextResponse.json({
        reply:
          locale === "en"
            ? "I didn't catch that — could you rephrase?"
            : "No te entendí, ¿podés repetirlo?",
      });
    }

    if (!isSupabaseConfigured) {
      // Modo demo (sin Supabase): responde con la semilla local y NO
      // escribe nada (la captura de contacto no persiste sin base). El
      // límite por IP sigue activo (memoria compartida).
      const limit = await checkRateLimit({
        scope: "arm",
        raw: clientIp(request),
        rule: WRITE_RULES.publicForm,
      });
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "RATE_LIMIT", retryAfterSeconds: limit.retryAfterSeconds },
          { status: 429, headers: rateLimitHeaders(limit.retryAfterSeconds) },
        );
      }
      const demo = responderArm({
        items: DEMO_CONOCIMIENTO[locale],
        ajustes: DEMO_AJUSTES,
        datos: DEMO_DATOS_PUBLICOS,
        estado: { full_name: null, phone: null },
        text,
        locale,
      });
      return NextResponse.json({ reply: demo.reply, demo: true });
    }
    const db = await getSupabaseServerClient();
    if (!db) {
      return NextResponse.json({ error: "ARM_INDISPONIBLE" }, { status: 503 });
    }

    // Límite público por IP (misma regla que el formulario de prueba). El
    // RPC además frena por token (30/hora) en la base.
    const limit = await checkRateLimit({
      scope: "arm",
      raw: clientIp(request),
      rule: WRITE_RULES.publicForm,
      client: db,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "RATE_LIMIT", retryAfterSeconds: limit.retryAfterSeconds },
        { status: 429, headers: rateLimitHeaders(limit.retryAfterSeconds) },
      );
    }

    if (!(await canalAbierto(db))) {
      return NextResponse.json({ error: "CANAL_APAGADO" }, { status: 403 });
    }

    // Asegura el hilo con el idioma del visitante (idempotente) y luego
    // registra el mensaje. Sin esto el RPC dejaría el hilo en 'es'.
    const hiloCreado = await db.rpc("arm_hilo_visitante", {
      p_token: token,
      p_locale: locale,
    });
    if (hiloCreado.error) {
      const code = hiloCreado.error.message ?? "";
      if (code.includes("CANAL_APAGADO")) {
        return NextResponse.json({ error: "CANAL_APAGADO" }, { status: 403 });
      }
      throw new Error(code);
    }

    const enviado = await db.rpc("arm_enviar_visitante", {
      p_token: token,
      p_text: text,
    });
    if (enviado.error) {
      const code = enviado.error.message ?? "";
      if (code.includes("RATE_LIMIT")) {
        return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
      }
      if (code.includes("MENSAJE_INVALIDO")) {
        return NextResponse.json({ error: "INVALID" }, { status: 422 });
      }
      if (code.includes("CANAL_APAGADO")) {
        return NextResponse.json({ error: "CANAL_APAGADO" }, { status: 403 });
      }
      throw new Error(code);
    }

    const hist = await historial(db, token);
    if (!hist) {
      return NextResponse.json({ error: "ARM_INDISPONIBLE" }, { status: 503 });
    }

    // Socio (hilo vinculado): el bot se calla, el equipo responde en la
    // bandeja. No capturamos ni respondemos datos de su ficha.
    if (hist.contacto.socio) {
      await notifyCajaArmChat({
        token,
        isMember: true,
        fullName: hist.contacto.full_name,
        phone: hist.contacto.phone,
        text,
      });
      return NextResponse.json({
        reply:
          locale === "en"
            ? "I've passed this to the team — someone will reply here shortly."
            : "Lo pasé al equipo, alguien te responde acá enseguida.",
        contacto: {
          full_name: hist.contacto.full_name,
          phone: hist.contacto.phone,
        },
      });
    }

    const [items, ajustes, datos] = await Promise.all([
      cargarConocimiento(db, locale),
      cargarAjustes(db),
      cargarDatosPublicos(db),
    ]);

    const resultado = responderArm({
      items,
      ajustes,
      datos,
      estado: {
        full_name: hist.contacto.full_name,
        phone: hist.contacto.phone,
      },
      text,
      locale,
    });

    // Captura progresiva → RPCs (el lead sólo nace con nombre + teléfono
    // válidos, dentro de `arm_vincular_contacto`).
    let capturedLead = false;
    if (resultado.capture) {
      const nombreFinal =
        resultado.capture.full_name ?? hist.contacto.full_name;
      const telefonoFinal = resultado.capture.phone ?? hist.contacto.phone;
      if (nombreFinal && telefonoFinal) {
        await db.rpc("arm_vincular_contacto", {
          p_token: token,
          p_full_name: nombreFinal,
          p_phone: telefonoFinal,
        });
        capturedLead = true;
      } else {
        await db.rpc("arm_anotar_contacto", {
          p_token: token,
          p_full_name: resultado.capture.full_name ?? null,
          p_phone: resultado.capture.phone ?? null,
        });
      }
    }

    await db.rpc("arm_responder_asistente", {
      p_token: token,
      p_text: resultado.reply,
    });

    const histTras = await historial(db, token);
    await notifyCajaArmChat({
      token,
      isMember: false,
      fullName: histTras?.contacto.full_name ?? hist.contacto.full_name,
      phone: histTras?.contacto.phone ?? hist.contacto.phone,
      text,
      capturedLead,
    });
    return NextResponse.json({
      reply: resultado.reply,
      contacto: {
        full_name: histTras?.contacto.full_name ?? hist.contacto.full_name,
        phone: histTras?.contacto.phone ?? hist.contacto.phone,
      },
    });
  } catch (e) {
    console.error("ARM POST error", e);
    return NextResponse.json({ error: "ARM_INDISPONIBLE" }, { status: 503 });
  }
}
