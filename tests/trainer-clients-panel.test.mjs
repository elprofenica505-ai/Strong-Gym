import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./helpers/react-loader.mjs";

const load = createLoader({
  "next/navigation": `export const useRouter=()=>({refresh(){}});`,
  "next/link": `import React from "${import.meta.resolve("react")}"; export default function Link({href,children,...props}){return React.createElement("a",{href,...props},children);}`,
  "next/image": `import React from "${import.meta.resolve("react")}"; export default function Image({fill,priority,sizes,...props}){return React.createElement("img",props);}`,
});
const { TrainerClientsPanel } = await load("components/admin/trainer-clients-panel.tsx");
const render = (initialRoster, searchEnabled = true) =>
  renderToStaticMarkup(
    React.createElement(TrainerClientsPanel, {
      initialRoster,
      searchEnabled,
      locale: "es",
    }),
  );

const roster = [
  { clientId: "client-a", fullName: "Ana López", visits30d: 8, visitedToday: true },
  { clientId: "client-b", fullName: "Bruno Ruiz", visits30d: 0, visitedToday: false },
];

test("el panel del entrenador ofrece resumen del día y seguimiento accionable", () => {
  const html = render(roster);
  assert.match(html, /Entrená con/);
  assert.match(html, /trainer-dashboard-hero\.jpg/);
  assert.match(html, /Asistencia de hoy/);
  assert.match(html, /Asistieron hoy/);
  assert.match(html, /Para dar seguimiento/);
  assert.match(html, /1 cliente sin visitas registradas/);
  assert.match(html, /Buscar entre mis clientes/);
  assert.match(html, /Sin visitas · 30 días/);
});

test("cada tarjeta de cliente abre su ficha de progreso y muestra actividad", () => {
  const html = render(roster);
  assert.match(html, /href="\/es\/panel\/progreso\/client-a"/);
  assert.match(html, /href="\/es\/panel\/progreso\/client-b"/);
  assert.match(html, /Ana López/);
  assert.match(html, /Bruno Ruiz/);
  assert.match(html, /Asistió hoy/);
  assert.match(html, /8 visitas en 30 días/);
});

test("un entrenador sin clientes recibe orientación y no una lista vacía sin contexto", () => {
  const html = render([]);
  assert.match(html, /Tu próxima/);
  assert.match(html, /Tu lista aparecerá aquí/);
  assert.match(html, /Buscar un cliente/);
  assert.match(html, /Pedir acceso a otro cliente/);
  assert.doesNotMatch(html, /Sin visitas · 30 días/);
});

test("si administración desactiva solicitudes, se informa sin mostrar búsquedas", () => {
  const html = render([], false);
  assert.match(html, /El administrador desactivó por ahora la búsqueda/);
  assert.doesNotMatch(html, /Buscar un cliente/);
});
