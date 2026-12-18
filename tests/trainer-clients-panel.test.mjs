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

const TODAY = "2026-12-17";
const floor = [
  {
    clientId: "client-ana",
    fullName: "Ana López",
    planName: "Mensual",
    visits30d: 10,
    visitedToday: true,
    lastMeasuredOn: "2026-12-10",
    isMyPersonalized: true,
    isAssigned: true,
  },
  {
    clientId: "client-luis",
    fullName: "Luis Mena",
    planName: "Quincenal",
    visits30d: 6,
    visitedToday: true,
    lastMeasuredOn: "2026-11-01",
    isMyPersonalized: false,
    isAssigned: false,
  },
  {
    clientId: "client-bruno",
    fullName: "Bruno Ruiz",
    planName: "Mensual",
    visits30d: 0,
    visitedToday: false,
    lastMeasuredOn: null,
    isMyPersonalized: false,
    isAssigned: false,
  },
];

const render = (props) =>
  renderToStaticMarkup(
    React.createElement(TrainerClientsPanel, {
      initialFloor: floor,
      todayLocal: TODAY,
      searchEnabled: true,
      locale: "es",
      ...props,
    }),
  );

test("Piso del gimnasio abre con dos pestañas, filtro Hoy en sala y aviso de sin medir", () => {
  const html = render();
  assert.match(html, /trainer-dashboard-hero\.jpg/);
  assert.match(html, /Piso del gimnasio/);
  assert.match(html, /Mis personalizados/);
  assert.match(html, /Hoy en sala \(2\)/);
  assert.match(html, /Sin medir · 30\+ días \(2\)/);
  assert.match(html, /Todos \(3\)/);
  // Hoy en sala muestra Ana y Luis, no Bruno (no vino hoy)
  assert.match(html, /href="\/es\/panel\/progreso\/client-ana"/);
  assert.match(html, /href="\/es\/panel\/progreso\/client-luis"/);
  assert.doesNotMatch(html, /Bruno Ruiz/);
  // Plan (solo nombre) y estado de medición
  assert.match(html, /Mensual/);
  assert.match(html, /Quincenal/);
  assert.match(html, /Sin medir hace 46 días/);
  assert.match(html, /Medido hace 7 días/);
  assert.match(html, /1 socio presente hoy lleva más de 30 días sin medirse/);
  // Sin clases amber/yellow en la paleta de marca
  assert.doesNotMatch(html, /amber-/);
  // Sin precios ni contacto
  assert.doesNotMatch(html, /C\$|US\$|@\w+\./);
});

test("pestaña Mis personalizados muestra únicamente los socios personalizados del entrenador", () => {
  const html = render({ defaultTab: "personalized" });
  assert.match(html, /Ana López/);
  assert.doesNotMatch(html, /Luis Mena/);
  assert.doesNotMatch(html, /Bruno Ruiz/);
  assert.match(html, /Abrir ficha personalizada/);
});

test("sin personalizados muestra estado vacío claro en la pestaña Mis personalizados", () => {
  const html = render({
    defaultTab: "personalized",
    initialFloor: floor.filter((r) => !r.isMyPersonalized),
  });
  assert.match(html, /Todavía no tenés socios personalizados/);
  assert.match(html, /Pedir asignación personalizada/);
});

test("si administración desactiva solicitudes, no muestra el buscador de pedido", () => {
  const html = render({ searchEnabled: false });
  assert.match(html, /El administrador desactivó por ahora las solicitudes/);
  assert.doesNotMatch(html, /Nombre del socio \(mínimo 3 letras\)/);
});

test("si hoy aún no entra nadie, ofrece accesos rápidos a sin medir y todos", () => {
  const html = render({
    initialFloor: floor.map((r) => ({ ...r, visitedToday: false })),
  });
  assert.match(html, /Todavía no hay socios con entrada registrada hoy/);
  assert.match(html, /Ver sin medir 30\+ días \(2\)/);
  assert.match(html, /Ver todos los activos \(3\)/);
});
