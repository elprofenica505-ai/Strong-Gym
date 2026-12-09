"use client";

/**
 * Panel de conversación del asistente ARM (widget de la web pública).
 *
 * Sin dependencias externas: el token vive en sessionStorage, las mensajes
 * salen por /api/arm y el canal apagado se muestra como «cerrado» (el
 * widget entero ni siquiera se monta en ese caso).
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { ArrowUp, Minus, X } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { ARM_ROBOT_ICON } from "./arm-icon";

export interface ArmMensaje {
  role: string;
  text: string;
}

interface Props {
  assistantName: string;
  mensajes: ArmMensaje[];
  onSend: (text: string) => Promise<string>;
  /** Minimizar / cerrar el panel (la burbuja queda a cargo del widget). */
  onClose: () => void;
  open: boolean;
}

const ROL_VISITANTE = "visitante";

export function ArmChat({
  assistantName,
  mensajes: iniciales,
  onSend,
  onClose,
  open,
}: Props) {
  const { dict } = useDictionary();
  const [mensajes, setMensajes] = useState<ArmMensaje[]>(iniciales);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const finRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    finRef.current?.scrollIntoView({ block: "end" });
  }, [mensajes.length, enviando]);

  async function enviar(event: FormEvent) {
    event.preventDefault();
    const limpio = texto.trim();
    if (!limpio || enviando) return;
    setEnviando(true);
    setError(null);
    setTexto("");
    setMensajes((prev) => [...prev, { role: ROL_VISITANTE, text: limpio }]);
    try {
      const respuesta = await onSend(limpio);
      setMensajes((prev) => [...prev, { role: "asistente", text: respuesta }]);
    } catch (e) {
      // Devolvemos el mensaje al usuario para que no se pierda.
      setTexto(limpio);
      const codigo = e instanceof Error ? e.message : "";
      setError(
        codigo.includes("RATE_LIMIT")
          ? dict.arm.rateLimited
          : codigo.includes("CANAL_APAGADO") || codigo.includes("CERRADO")
            ? dict.arm.closedThread
            : dict.arm.error,
      );
    } finally {
      setEnviando(false);
    }
  }

  /** Enviar una sugerencia rápida (sin evento de form). */
  async function enviarPorSugerencia(texto: string) {
    const limpio = texto.trim();
    if (!limpio || enviando) return;
    setEnviando(true);
    setError(null);
    setTexto("");
    setMensajes((prev) => [...prev, { role: ROL_VISITANTE, text: limpio }]);
    try {
      const respuesta = await onSend(limpio);
      setMensajes((prev) => [...prev, { role: "asistente", text: respuesta }]);
    } catch (e) {
      setTexto(limpio);
      const codigo = e instanceof Error ? e.message : "";
      setError(
        codigo.includes("RATE_LIMIT")
          ? dict.arm.rateLimited
          : codigo.includes("CANAL_APAGADO") || codigo.includes("CERRADO")
            ? dict.arm.closedThread
            : dict.arm.error,
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section
      id="arm-panel"
      aria-label={dict.arm.title}
      className="pointer-events-auto flex h-full w-full flex-col overflow-hidden rounded-3xl border border-line bg-card shadow-2xl shadow-black/40 motion-safe:animate-rise"
      data-testid="arm-panel"
    >
      <header className="flex items-center gap-3 border-b border-line bg-cloud px-4 py-3">
        <Image
          src={ARM_ROBOT_ICON}
          alt=""
          aria-hidden="true"
          width={44}
          height={44}
          className="size-11 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {assistantName}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-fog">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-ok"
            />
            {dict.arm.online}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={dict.arm.minimize}
          className="flex size-9 items-center justify-center rounded-full text-fog transition hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={dict.arm.close}
          className="flex size-9 items-center justify-center rounded-full text-fog transition hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </header>

      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {mensajes.length === 0 ? (
          <p className="text-sm text-fog">{dict.arm.empty}</p>
        ) : null}
        {mensajes.map((m, i) => (
          <p
            key={`${m.role}-${i}`}
            className={
              m.role === ROL_VISITANTE
                ? "ml-8 rounded-2xl rounded-br-sm bg-brand px-3.5 py-2.5 text-sm text-white"
                : "mr-8 rounded-2xl rounded-bl-sm bg-line px-3.5 py-2.5 text-sm text-ink"
            }
          >
            {m.text}
          </p>
        ))}
        {enviando ? (
          <p className="mr-8 rounded-2xl rounded-bl-sm bg-line px-3.5 py-2.5 text-sm text-fog">
            {dict.arm.thinking}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        ) : null}
        <div ref={finRef} />
      </div>

      {/* Sugerencias rápidas: sólo al iniciar la conversación. */}
      {mensajes.filter((m) => m.role === ROL_VISITANTE).length === 0 ? (
        <div className="flex flex-wrap gap-2 border-t border-line px-3 pt-3">
          {(dict.arm.suggestions ?? []).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                if (enviando) return;
                setTexto("");
                void enviarPorSugerencia(s);
              }}
              className="rounded-full border border-line bg-paper px-3 py-1.5 text-xs text-ink transition hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      <form
        onSubmit={enviar}
        className="flex items-center gap-2 border-t border-line px-3 py-3"
      >
        <label htmlFor="arm-input" className="sr-only">
          {dict.arm.inputPlaceholder}
        </label>
        <input
          id="arm-input"
          ref={inputRef}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={1000}
          autoComplete="off"
          placeholder={dict.arm.inputPlaceholder}
          className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-paper px-4 text-sm text-ink placeholder:text-fog focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        <button
          type="submit"
          disabled={enviando || texto.trim() === ""}
          aria-label={dict.arm.send}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <ArrowUp aria-hidden="true" className="size-5" />
        </button>
      </form>
    </section>
  );
}
