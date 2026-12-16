"use client";

/**
 * Tab «Asistente» del panel: bandeja de conversaciones (admin, caja y
 * superadmin) + configuración (sólo admin: interruptor del canal, editor
 * de preguntas/respuestas y textos del bot).
 *
 * Las escrituras pasan por /api/admin/arm (staff) y /api/admin/arm/config
 * (admin); en base los RPC vuelven a validar `crm_is_staff()` / `is_admin()`.
 */

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Bot,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";

interface Hilo {
  id: string;
  status: string;
  locale: string;
  staff_unread: number;
  visitor_unread: number;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  lead_id: string | null;
  client_id: string | null;
  last_message: string | null;
  last_message_at: string | null;
  created_at: string;
}

interface Mensaje {
  id: string;
  role: string;
  text: string;
  created_at: string;
}

interface Conocimiento {
  id: string;
  locale: string;
  question: string;
  keywords: string;
  answer: string;
  enabled: boolean;
  sort: number;
}

interface Ajustes {
  assistant_name: string;
  welcome_es: string;
  welcome_en: string;
  fallback_es: string;
  fallback_en: string;
  hours_es: string;
  hours_en: string;
  /** Cambia en cada guardado: sirve de key para remontar el editor. */
  updated_at?: string;
}

interface Canal {
  channel: string;
  enabled: boolean;
  note: string;
}

type Vista = "inbox" | "config";

export function ArmInbox({
  isDemo,
  onUnreadChange,
}: {
  isDemo: boolean;
  onUnreadChange?: (n: number) => void;
}) {
  const { dict } = useDictionary();
  const t = dict.admin.arm;

  const [vista, setVista] = useState<Vista>("inbox");
  const [hilos, setHilos] = useState<Hilo[]>([]);
  const [cargando, setCargando] = useState(!isDemo);
  const [error, setError] = useState(false);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [hiloActual, setHiloActual] = useState<Hilo | null>(null);
  const [respuesta, setRespuesta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargarHilos = useCallback(() => {
    fetch("/api/admin/arm")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no")) ))
      .then((data: { threads?: Hilo[] }) => {
        const lista = data.threads ?? [];
        setHilos(lista);
        onUnreadChange?.(
          lista.filter((h) => (h.staff_unread ?? 0) > 0).length,
        );
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => setCargando(false));
  }, [onUnreadChange]);

  useEffect(() => {
    if (!isDemo) cargarHilos();
  }, [cargarHilos, isDemo]);

  const abrir = useCallback((id: string) => {
    setSeleccion(id);
    setMensajes([]);
    setAviso(null);
    fetch(`/api/admin/arm?id=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no"))))
      .then((data: { thread?: Hilo | null; mensajes?: Mensaje[] }) => {
        setMensajes(data.mensajes ?? []);
        setHiloActual(data.thread ?? null);
        // El conteo de no-leídos se limpia al abrir.
        setHilos((prev) =>
          prev.map((h) => (h.id === id ? { ...h, staff_unread: 0 } : h)),
        );
      })
      .catch(() => setAviso(t.threadError));
  }, [t.threadError]);

  async function postArm(body: Record<string, unknown>): Promise<boolean> {
    const res = await fetch("/api/admin/arm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  }

  async function enviarRespuesta(event: FormEvent) {
    event.preventDefault();
    const texto = respuesta.trim();
    if (!texto || !seleccion || enviando) return;
    setEnviando(true);
    const ok = await postArm({ action: "reply", id: seleccion, text: texto });
    setEnviando(false);
    if (!ok) {
      setAviso(t.replyFailed);
      return;
    }
    setRespuesta("");
    setAviso(t.sent);
    // Recarga el hilo y la lista (el no-leído del visitante subió).
    void abrir(seleccion);
    cargarHilos();
  }

  async function cambiarEstado(accion: "close" | "reopen") {
    if (!seleccion) return;
    const ok = await postArm({ action: accion, id: seleccion });
    if (!ok) {
      setAviso(t.replyFailed);
      return;
    }
    void abrir(seleccion);
    cargarHilos();
  }

  const noLeidos = hilos.reduce((n, h) => n + (h.staff_unread > 0 ? 1 : 0), 0);

  if (isDemo) {
    return (
      <div className="rounded-2xl border border-line bg-card p-6 text-sm text-fog">
        {t.demoNotice}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setVista("inbox")}
          aria-pressed={vista === "inbox"}
          className={`min-h-11 rounded-full border px-4 text-sm font-medium transition ${
            vista === "inbox"
              ? "border-brand bg-brand/10 text-brand"
              : "border-line bg-card text-fog hover:text-ink"
          }`}
        >
          <MessageSquare aria-hidden="true" className="mr-1.5 inline size-4" />
          {t.inbox}
          {noLeidos > 0 ? (
            <span className="ml-2 rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-bold text-onbrand">
              {noLeidos}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setVista("config")}
          aria-pressed={vista === "config"}
          className={`min-h-11 rounded-full border px-4 text-sm font-medium transition ${
            vista === "config"
              ? "border-brand bg-brand/10 text-brand"
              : "border-line bg-card text-fog hover:text-ink"
          }`}
        >
          <Bot aria-hidden="true" className="mr-1.5 inline size-4" />
          {t.config}
        </button>
      </div>

      {vista === "inbox" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <section
            aria-label={t.inbox}
            className="rounded-2xl border border-line bg-card"
          >
            <h3 className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">
              {t.inbox}
            </h3>
            {cargando ? (
              <p className="px-4 py-6 text-sm text-fog">{t.loading}</p>
            ) : error ? (
              <p className="px-4 py-6 text-sm text-alert">{t.error}</p>
            ) : hilos.length === 0 ? (
              <p className="px-4 py-6 text-sm text-fog">{t.empty}</p>
            ) : (
              <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
                {hilos.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => abrir(h.id)}
                      aria-current={seleccion === h.id}
                      className={`w-full px-4 py-3 text-left transition hover:bg-line/40 ${
                        seleccion === h.id ? "bg-line/60" : ""
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">
                          {h.full_name || t.visitor}
                        </span>
                        {h.staff_unread > 0 ? (
                          <span className="shrink-0 rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-bold text-onbrand">
                            {h.staff_unread}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-fog">
                        {h.last_message ?? "—"}
                      </span>
                      <span className="mt-1 flex items-center gap-2 text-[11px] text-fog">
                        <span
                          className={
                            h.status === "abierta" ? "text-ok" : "text-fog"
                          }
                        >
                          {h.status === "abierta" ? t.open : t.closed}
                        </span>
                        {h.lead_id ? <span>{t.lead}</span> : null}
                        {h.client_id ? <span>{t.client}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ArmThreadView
            hilo={hiloActual}
            mensajes={mensajes}
            aviso={seleccion ? aviso : null}
            respuesta={respuesta}
            enviando={enviando}
            onRespuesta={setRespuesta}
            onEnviar={enviarRespuesta}
            onEstado={(accion) => void cambiarEstado(accion)}
            onCerrar={() => setSeleccion(null)}
            mostrar={!seleccion}
          />
        </div>
      ) : (
        <ConfigVista isDemo={isDemo} />
      )}
    </div>
  );
}

/**
 * Panel derecho de la bandeja: datos del contacto, mensajes y respuesta
 * manual. Exportado a secas (sin fetch) para las pruebas de UI.
 */
export function ArmThreadView({
  hilo,
  mensajes,
  aviso,
  respuesta,
  enviando,
  onRespuesta,
  onEnviar,
  onEstado,
  onCerrar,
  mostrar,
}: {
  hilo: Hilo | null;
  mensajes: Mensaje[];
  aviso: string | null;
  respuesta: string;
  enviando: boolean;
  onRespuesta: (v: string) => void;
  onEnviar: (e: FormEvent) => void;
  onEstado: (accion: "close" | "reopen") => void;
  onCerrar: () => void;
  /** true = sin hilo seleccionado (muestra el mensaje de espera). */
  mostrar: boolean;
}) {
  const { dict } = useDictionary();
  const t = dict.admin.arm;

  return (
    <section
      aria-label={t.noThread}
      className="flex min-h-[20rem] flex-col rounded-2xl border border-line bg-card"
    >
      {mostrar ? (
        <p className="m-auto px-4 py-6 text-sm text-fog">{t.noThread}</p>
      ) : (
        <>
          <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {hilo?.full_name || t.visitor}
              </p>
              <p className="truncate text-xs text-fog">
                {[
                  hilo?.phone,
                  hilo?.email,
                  hilo?.lead_id ? t.lead : null,
                  hilo?.client_id ? t.client : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || t.noContact}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => onEstado(hilo?.status === "abierta" ? "close" : "reopen")}
                className="min-h-9 rounded-full border border-line px-3 text-xs font-medium text-fog transition hover:text-ink"
              >
                {hilo?.status === "abierta" ? t.closeThread : t.reopenThread}
              </button>
              <button
                type="button"
                onClick={onCerrar}
                aria-label={t.noThread}
                className="flex size-9 items-center justify-center rounded-full text-fog transition hover:text-ink"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          </header>

          <div
            role="log"
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            {mensajes.length === 0 ? (
              <p className="text-sm text-fog">{t.empty}</p>
            ) : null}
            {mensajes.map((m) => (
              <p
                key={m.id}
                className={
                  m.role === "staff"
                    ? "ml-8 rounded-2xl rounded-br-sm bg-brand/15 px-3.5 py-2.5 text-sm text-ink"
                    : m.role === "asistente"
                      ? "mr-8 rounded-2xl rounded-bl-sm bg-line px-3.5 py-2.5 text-sm text-mist"
                      : "mr-8 rounded-2xl rounded-bl-sm bg-paper px-3.5 py-2.5 text-sm text-ink"
                }
              >
                {m.text}
              </p>
            ))}
            {aviso ? (
              <p role="alert" className="text-sm text-alert">
                {aviso}
              </p>
            ) : null}
          </div>

          <form
            onSubmit={onEnviar}
            className="flex items-center gap-2 border-t border-line px-3 py-3"
          >
            <label htmlFor="arm-respuesta" className="sr-only">
              {t.replyPlaceholder}
            </label>
            <input
              id="arm-respuesta"
              value={respuesta}
              onChange={(e) => onRespuesta(e.target.value)}
              maxLength={1000}
              placeholder={t.replyPlaceholder}
              className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-paper px-4 text-sm text-ink placeholder:text-fog focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            <button
              type="submit"
              disabled={enviando || respuesta.trim() === ""}
              aria-label={t.send}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-onbrand transition hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send aria-hidden="true" className="size-4" />
            </button>
          </form>
        </>
      )}
    </section>
  );
}

/** Configuración: sólo admin (la API responde 403 al resto). */
function ConfigVista({ isDemo }: { isDemo: boolean }) {
  const { dict } = useDictionary();
  const t = dict.admin.arm;
  const [canales, setCanales] = useState<Canal[]>([]);
  const [conocimiento, setConocimiento] = useState<Conocimiento[]>([]);
  const [ajustes, setAjustes] = useState<Ajustes | null>(null);
  const [cargando, setCargando] = useState(!isDemo);
  const [denegado, setDenegado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(() => {
    fetch("/api/admin/arm/config")
      .then((r) => {
        if (r.status === 403 || r.status === 401) {
          setDenegado(true);
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then(
        (data: {
          channels?: Canal[];
          knowledge?: Conocimiento[];
          settings?: Ajustes | null;
        } | null) => {
          if (!data) return;
          setCanales(data.channels ?? []);
          setConocimiento(data.knowledge ?? []);
          setAjustes(data.settings ?? null);
        },
      )
      .catch(() => undefined)
      .finally(() => setCargando(false));
  }, []);

  useEffect(() => {
    if (!isDemo) cargar();
  }, [cargar, isDemo]);

  async function postConfig(body: Record<string, unknown>): Promise<boolean> {
    const res = await fetch("/api/admin/arm/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  }

  async function alternarCanal() {
    const interno = canales.find((c) => c.channel === "interno");
    const ok = await postConfig({
      action: "channel",
      key: "interno",
      enabled: !(interno?.enabled ?? false),
    });
    setAviso(ok ? t.channelSaved : t.channelFailed);
    if (ok) cargar();
  }

  if (isDemo) {
    return (
      <div className="rounded-2xl border border-line bg-card p-6 text-sm text-fog">
        {t.demoNotice}
      </div>
    );
  }
  if (cargando) {
    return <p className="text-sm text-fog">{t.loading}</p>;
  }
  if (denegado) {
    return (
      <p className="flex items-center gap-2 rounded-2xl border border-line bg-card p-6 text-sm text-fog">
        <Lock aria-hidden="true" className="size-4" />
        {t.adminOnly}
      </p>
    );
  }

  const interno = canales.find((c) => c.channel === "interno");
  const otros = canales.filter((c) => c.channel !== "interno");

  return (
    <div className="space-y-6">
      {aviso ? (
        <p role="status" className="text-sm text-ok">
          {aviso}
        </p>
      ) : null}

      {/* Interruptor del canal */}
      <section className="rounded-2xl border border-line bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">{t.switchLabel}</h3>
            <p className="mt-1 max-w-md text-xs text-fog">{t.switchHint}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={interno?.enabled ?? false}
            aria-label={t.switchLabel}
            onClick={() => void alternarCanal()}
            className={`relative min-h-11 w-24 rounded-full border px-1 text-xs font-semibold transition ${
              interno?.enabled
                ? "border-ok/50 bg-ok/20 text-ok"
                : "border-line bg-paper text-fog"
            }`}
          >
            <span
              className={`absolute top-1/2 size-8 -translate-y-1/2 rounded-full bg-ink transition-all ${
                interno?.enabled ? "left-[calc(100%-2.25rem)]" : "left-1"
              }`}
            />
            <span
              className={`relative z-10 block ${interno?.enabled ? "pl-10" : "pr-2 text-right"}`}
            >
              {interno?.enabled ? t.switchOn : t.switchOff}
            </span>
          </button>
        </div>
        {otros.length > 0 ? (
          <ul className="mt-4 space-y-1 border-t border-line pt-3">
            {otros.map((c) => (
              <li key={c.channel} className="text-xs text-fog">
                <span className="font-medium text-mist">{c.channel}</span> ·{" "}
                {c.enabled ? t.switchOn : t.switchOff} — {c.note}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <ConocimientoEditor
        items={conocimiento}
        onCambio={cargar}
        postConfig={postConfig}
      />

      {/* key = updated_at: cada guardado remonta el editor con los textos
          freschos, sin efectos que sincronicen estado. */}
      <AjustesEditor
        key={ajustes?.updated_at ?? "sin-ajustes"}
        ajustes={ajustes}
        postConfig={postConfig}
        onGuardado={() => {
          setAviso(t.settingsSaved);
          cargar();
        }}
      />
    </div>
  );
}

function ConocimientoEditor({
  items,
  onCambio,
  postConfig,
}: {
  items: Conocimiento[];
  onCambio: () => void;
  postConfig: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const { dict } = useDictionary();
  const t = dict.admin.arm;
  const [editando, setEditando] = useState<Conocimiento | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const vacio: Conocimiento = {
    id: "",
    locale: "es",
    question: "",
    keywords: "",
    answer: "",
    enabled: true,
    sort: 0,
  };

  async function guardar(event: FormEvent) {
    event.preventDefault();
    if (!editando) return;
    const ok = await postConfig({
      action: "save-knowledge",
      item: {
        id: editando.id || null,
        locale: editando.locale,
        question: editando.question,
        keywords: editando.keywords,
        answer: editando.answer,
        enabled: editando.enabled,
        sort: editando.sort,
      },
    });
    setAviso(ok ? t.knowledgeSaved : t.knowledgeFailed);
    if (ok) {
      setEditando(null);
      onCambio();
    }
  }

  async function borrar(item: Conocimiento) {
    if (!window.confirm(t.knowledgeDeleteConfirm)) return;
    const ok = await postConfig({ action: "delete-knowledge", id: item.id });
    setAviso(ok ? t.knowledgeSaved : t.knowledgeFailed);
    if (ok) onCambio();
  }

  return (
    <section className="rounded-2xl border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink">{t.knowledge}</h3>
        <button
          type="button"
          onClick={() => {
            setEditando({ ...vacio });
          }}
          className="flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium text-fog transition hover:text-ink"
        >
          <Plus aria-hidden="true" className="size-4" />
          {t.knowledgeAdd}
        </button>
      </div>

      {aviso ? (
        <p role="status" className="mt-3 text-sm text-ok">
          {aviso}
        </p>
      ) : null}

      {editando ? (
        <form onSubmit={guardar} className="mt-4 space-y-3 rounded-xl border border-line bg-paper p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-fog">
              {t.knowledgeLocale}
              <select
                value={editando.locale}
                onChange={(e) =>
                  setEditando({ ...editando, locale: e.target.value })
                }
                className="mt-1 min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink"
              >
                <option value="es">es</option>
                <option value="en">en</option>
              </select>
            </label>
            <label className="flex items-end gap-2 pb-3 text-xs text-fog">
              <input
                type="checkbox"
                checked={editando.enabled}
                onChange={(e) =>
                  setEditando({ ...editando, enabled: e.target.checked })
                }
                className="size-5 accent-[var(--color-brand)]"
              />
              {t.knowledgeEnabled}
            </label>
          </div>
          <label className="block text-xs text-fog">
            {t.knowledgeQuestion}
            <input
              required
              minLength={2}
              maxLength={200}
              value={editando.question}
              onChange={(e) =>
                setEditando({ ...editando, question: e.target.value })
              }
              className="mt-1 min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink"
            />
          </label>
          <label className="block text-xs text-fog">
            {t.knowledgeKeywords}
            <input
              value={editando.keywords}
              onChange={(e) =>
                setEditando({ ...editando, keywords: e.target.value })
              }
              className="mt-1 min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink"
            />
          </label>
          <label className="block text-xs text-fog">
            {t.knowledgeAnswer}
            <textarea
              required
              minLength={2}
              maxLength={2000}
              rows={4}
              value={editando.answer}
              onChange={(e) =>
                setEditando({ ...editando, answer: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-11 rounded-full bg-brand px-5 text-sm font-semibold text-onbrand hover:bg-brand/90"
            >
              {t.knowledgeSave}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditando(null);
              }}
              className="min-h-11 rounded-full border border-line px-5 text-sm text-fog hover:text-ink"
            >
              <X aria-hidden="true" className="mr-1 inline size-4" />
              {dict.admin.leads.all}
            </button>
          </div>
        </form>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-fog">{t.knowledgeEmpty}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-ink">
                  <span className="mr-2 text-xs text-fog">[{item.locale}]</span>
                  {item.question}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-fog">
                  {item.answer}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label={`${t.knowledgeEdit}: ${item.question}`}
                  onClick={() => setEditando(item)}
                  className="flex size-9 items-center justify-center rounded-full text-fog transition hover:text-ink"
                >
                  <Pencil aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`${t.knowledgeDelete}: ${item.question}`}
                  onClick={() => void borrar(item)}
                  className="flex size-9 items-center justify-center rounded-full text-fog transition hover:text-alert"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AjustesEditor({
  ajustes,
  postConfig,
  onGuardado,
}: {
  ajustes: Ajustes | null;
  postConfig: (body: Record<string, unknown>) => Promise<boolean>;
  onGuardado: () => void;
}) {
  const { dict } = useDictionary();
  const t = dict.admin.arm;
  const [form, setForm] = useState<Ajustes | null>(ajustes);
  const [falla, setFalla] = useState(false);

  if (!form) return null;

  const campos: { key: keyof Ajustes; label: string }[] = [
    { key: "assistant_name", label: t.settingsName },
    { key: "welcome_es", label: t.settingsWelcomeEs },
    { key: "welcome_en", label: t.settingsWelcomeEn },
    { key: "fallback_es", label: t.settingsFallbackEs },
    { key: "fallback_en", label: t.settingsFallbackEn },
    { key: "hours_es", label: t.settingsHoursEs },
    { key: "hours_en", label: t.settingsHoursEn },
  ];

  async function guardar(event: FormEvent) {
    event.preventDefault();
    const ok = await postConfig({ action: "settings", settings: form });
    if (ok) {
      setFalla(false);
      onGuardado();
    } else {
      setFalla(true);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-card p-5">
      <h3 className="text-sm font-semibold text-ink">{t.settings}</h3>
      <form onSubmit={guardar} className="mt-4 grid gap-3 sm:grid-cols-2">
        {campos.map((c) => (
          <label key={c.key} className="block text-xs text-fog">
            {c.label}
            <input
              required
              value={form[c.key]}
              onChange={(e) => setForm({ ...form, [c.key]: e.target.value })}
              className="mt-1 min-h-11 w-full rounded-lg border border-line bg-paper px-3 text-sm text-ink"
            />
          </label>
        ))}
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="min-h-11 rounded-full bg-brand px-5 text-sm font-semibold text-onbrand hover:bg-brand/90"
          >
            {t.settingsSave}
          </button>
          {falla ? (
            <p role="alert" className="mt-2 text-sm text-alert">
              {t.settingsFailed}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
