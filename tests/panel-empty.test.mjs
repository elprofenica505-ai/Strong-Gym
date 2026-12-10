import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";

const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { AdminEmpty } = await createLoader({})("components/admin/admin-empty.tsx");

const html = (props) => renderToStaticMarkup(React.createElement(AdminEmpty, props));

test("sin acción: sólo el texto, ningún botón", () => {
  const h = html({ text: "No hay nada para mostrar." });
  assert.ok(h.includes("No hay nada para mostrar."));
  assert.ok(!h.includes("<button"), "no pinta botones si no hay acción");
  assert.ok(!h.includes("<a "), "no pinta enlaces si no hay cta");
});

test("cta: enlace de navegación con su etiqueta", () => {
  const h = html({
    text: "Sin deudas.",
    cta: { href: "/es/panel/clientes", label: "Ir a Clientes" },
  });
  assert.ok(h.includes('href="/es/panel/clientes"'));
  assert.ok(h.includes("Ir a Clientes"));
});

test("action: botón con la etiqueta pedida", () => {
  const h = html({
    text: "Sin resultados.",
    action: { label: "Quitar búsqueda", onClick: () => {} },
  });
  assert.ok(h.includes("<button"));
  assert.ok(h.includes("Quitar búsqueda"));
});

test("inset va sin borde propio; por defecto, tarjeta bordeada", () => {
  const inset = html({ text: "x", inset: true });
  assert.ok(!inset.includes("border-line"), "inset no dibuja su propio borde");
  const card = html({ text: "x" });
  assert.ok(card.includes("border-line"), "por defecto es una tarjeta");
});

test("className extra se suma (p. ej. margen arriba)", () => {
  const h = html({ text: "x", className: "mt-5" });
  assert.ok(h.includes("mt-5"));
});
