import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./helpers/react-loader.mjs";

/**
 * UI del asistente ARM (widget + bandeja).
 *
 * 1) abrir/cerrar/minimizar con aria bien puesto;
 * 2) movimiento sólo con `motion-safe` (reduced-motion respetado);
 * 3) la conversación renderiza mensajes y el input está etiquetado;
 * 4) la bandeja del panel: datos del contacto, mensajes y respuesta manual.
 */

const dictMod = await createLoader({ "server-only": "export {};" })(
  "i18n/dictionaries/es.ts",
);
const dict = dictMod.default;
const dictionary = `export const useDictionary = () => ({ locale: "es", dict: ${JSON.stringify(dict)} });`;

const loader = createLoader({
  "server-only": "export {};",
    "next/image": `export default function Image(props){ return "img"; }`,
  "@/components/providers/dictionary-provider": dictionary,
});

const { ArmBubble } = await loader("components/arm/arm-widget.tsx");
const { ArmChat } = await loader("components/arm/arm-chat.tsx");
const { ArmThreadView } = await loader("components/admin/arm-inbox.tsx");

const render = (Component, props) =>
  renderToStaticMarkup(React.createElement(Component, props));

// ---------------------------------------------------------------- abrir/cerrar
test("la burbuja anuncia abrir/cerrar con aria-expanded", () => {
  const cerrada = render(ArmBubble, { abierto: false, onToggle: () => {} });
  assert.match(cerrada, /aria-expanded="false"/);
  assert.match(cerrada, new RegExp(dict.arm.open));

  const abierta = render(ArmBubble, { abierto: true, onToggle: () => {} });
  assert.match(abierta, /aria-expanded="true"/);
  assert.match(abierta, new RegExp(dict.arm.close));
  assert.match(abierta, /aria-controls="arm-panel"/);
});

test("el panel se puede minimizar y cerrar, con etiquetas", () => {
  const html = render(ArmChat, {
    assistantName: "ARM",
    mensajes: [],
    onSend: async () => "",
    onClose: () => {},
    open: true,
  });
  assert.match(html, new RegExp(dict.arm.minimize));
  assert.match(html, new RegExp(dict.arm.close));
  assert.match(html, /id="arm-panel"/);
  // Botón de enviar con etiqueta y área cómoda para el pulgar.
  assert.match(html, new RegExp(dict.arm.send));
  assert.match(html, /min-h-11|min-h-\[2\.75rem\]|size-11/);
});

// ----------------------------------------------------------- reduced-motion
test("el widget sólo anima con motion-safe y el CSS respeta reduced-motion", () => {
  const burbuja = render(ArmBubble, {
    abierto: false,
    onToggle: () => {},
    drifting: true,
  });
  assert.match(burbuja, /motion-safe:animate-arm-drift/);
  assert.ok(
    !burbuja.includes("animate-arm-drift") || burbuja.includes("motion-safe:"),
    "sin motion-safe la animación no puede ir sola",
  );

  const panel = render(ArmChat, {
    assistantName: "ARM",
    mensajes: [],
    onSend: async () => "",
    onClose: () => {},
    open: true,
  });
  assert.match(panel, /motion-safe:animate-rise/);

  // Y el CSS global tiene la regla que apaga todo con reduced-motion.
  const css = readFileSync(
    fileURLToPath(new URL("../src/app/globals.css", import.meta.url)),
    "utf8",
  );
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

// --------------------------------------------------------- sugerencias rápidas
test("el chat muestra sugerencias rápidas al iniciar", () => {
  const html = render(ArmChat, {
    assistantName: "ARM",
    mensajes: [],
    onSend: async () => "",
    onClose: () => {},
    open: true,
  });
  const sugerencias = dict.arm.suggestions ?? [];
  assert.ok(sugerencias.length > 0, "hay sugerencias configuradas");
  for (const s of sugerencias) {
    assert.ok(html.includes(s), `la sugerencia «${s}» se renderiza`);
  }
});

// ------------------------------------------------------------- conversación
test("la conversación renderiza los mensajes y el input etiquetado", () => {
  const html = render(ArmChat, {
    assistantName: "ARM",
    mensajes: [
      { role: "asistente", text: "¡Hola! ¿En qué te puedo ayudar?" },
      { role: "visitante", text: "¿Tienen clase de prueba?" },
    ],
    onSend: async () => "",
    onClose: () => {},
    open: true,
  });
  assert.match(html, /¡Hola! ¿En qué te puedo ayudar\?/);
  assert.match(html, /¿Tienen clase de prueba\?/);
  assert.match(html, /role="log"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, new RegExp(`for="arm-input"`));
  assert.match(html, new RegExp(dict.arm.inputPlaceholder));
});

// ------------------------------------------------------- bandeja + respuesta
test("la bandeja muestra contacto, mensajes y el formulario de respuesta", () => {
  const hilo = {
    id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    status: "abierta",
    locale: "es",
    staff_unread: 2,
    visitor_unread: 1,
    full_name: "Juan Pérez",
    phone: "88881234",
    email: null,
    lead_id: "11111111-2222-4333-8444-555555555555",
    client_id: null,
    last_message: "Hola",
    last_message_at: "2026-12-01T10:00:00Z",
    created_at: "2026-12-01T09:00:00Z",
  };
  const html = render(ArmThreadView, {
    hilo,
    mensajes: [
      { id: "m1", role: "visitante", text: "¿Cuál es el horario?" },
      { id: "m2", role: "asistente", text: "De 6 a 22." },
      { id: "m3", role: "staff", text: "¡Te esperamos!" },
    ],
    aviso: null,
    respuesta: "",
    enviando: false,
    onRespuesta: () => {},
    onEnviar: () => {},
    onEstado: () => {},
    onCerrar: () => {},
    mostrar: false,
  });

  // Datos del contacto + asociación a lead.
  assert.match(html, /Juan Pérez/);
  assert.match(html, /88881234/);
  assert.match(html, new RegExp(dict.admin.arm.lead));
  // Los tres roles de mensaje, distinguibles.
  assert.match(html, /¿Cuál es el horario\?/);
  assert.match(html, /De 6 a 22\./);
  assert.match(html, /¡Te esperamos!/);
  // Formulario de respuesta manual + cerrar/reabrir.
  assert.match(html, new RegExp(`for="arm-respuesta"`));
  assert.match(html, new RegExp(dict.admin.arm.replyPlaceholder));
  assert.match(html, new RegExp(dict.admin.arm.closeThread));
  assert.match(html, new RegExp(dict.admin.arm.send));
});
