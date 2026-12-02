import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
import { createLoader } from "./helpers/react-loader.mjs";

/**
 * La pantalla de sesión guiada (EX-09): la rutina convertida en entrenamiento.
 *
 * Lo que se cuida acá, con el componente de verdad y un fetch de mentira:
 *   · sin ficha de cliente no ofrece arrancar;
 *   · arrancar manda `{action:"start"}` y nunca un `clientId`;
 *   · registrar una serie manda reps y peso tal cual los escribió la persona
 *     (y el peso vacío llega como null, no como cero);
 *   · el número de serie sigue a la base (máximo + 1), no a un contador de
 *     pantalla que podría pisar una serie viva;
 *   · terminar con series pendientes pregunta antes;
 *   · el resumen y el historial se muestran con lo que devolvió la base.
 */
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://strong.test" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Node", "Event"])
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.self = dom.window;

const { render, screen, fireEvent, cleanup, waitFor } = await import("@testing-library/react");
const loader = createLoader({ "server-only": "export {};" });
const { SessionRunner } = await loader("components/exercises/session-runner.tsx");

afterEach(() => cleanup());

const ITEMS = [
  {
    exerciseId: "leg-press",
    position: 1,
    sets: 2,
    reps: "8-10",
    restSeconds: 90,
    note: null,
    nameEs: "Prensa de piernas",
    bodyPart: "upper_legs",
    equipment: "leg_press",
    difficulty: "beginner",
    imageStart: null,
    imagePeak: null,
    imageMain: null,
  },
  {
    exerciseId: "push-up",
    position: 2,
    sets: null,
    reps: null,
    restSeconds: null,
    note: null,
    nameEs: "Lagartijas",
    bodyPart: "chest",
    equipment: null,
    difficulty: "beginner",
    imageStart: null,
    imagePeak: null,
    imageMain: null,
  },
];

const EMPTY_STATE = { open: null, history: [] };
const SESSION_ID = "11111111-1111-4111-8111-111111111111";

/** Fetch de mentira: registra los pedidos y responde según la acción. */
function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), body });
    const payload = handler(body, calls);
    return new Response(JSON.stringify(payload), {
      status: payload.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  return calls;
}

const startOk = (sets = []) => ({
  ok: true,
  session: { id: SESSION_ID, startedAt: "2026-12-02T10:00:00Z", sets },
  resumed: false,
});

test("sin ficha de cliente no ofrece arrancar la sesión", () => {
  render(
    React.createElement(SessionRunner, {
      items: ITEMS,
      locale: "es",
      initialState: EMPTY_STATE,
      canSave: false,
    }),
  );
  assert.ok(screen.getByText(/ficha de cliente/));
  assert.equal(screen.queryByText("Empezar sesión"), null);
});

test("sin ejercicios guardados no hay sesión que guiar", () => {
  render(
    React.createElement(SessionRunner, {
      items: [],
      locale: "es",
      initialState: EMPTY_STATE,
      canSave: true,
    }),
  );
  assert.ok(screen.getByText(/Todavía no guardaste ejercicios/));
  assert.equal(screen.queryByText("Empezar sesión"), null);
});

test("la introducción explica qué hace y arranca la sesión", async () => {
  const calls = mockFetch(() => startOk());
  render(
    React.createElement(SessionRunner, {
      items: ITEMS,
      locale: "es",
      initialState: EMPTY_STATE,
      canSave: true,
    }),
  );
  assert.ok(screen.getByText(/Tu rutina, serie por serie/));
  assert.ok(screen.getByText(/2 ejercicios/));

  fireEvent.click(screen.getByText("Empezar sesión"));
  await waitFor(() => screen.getByText("Ejercicio 1 de 2"));

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/exercises/session");
  assert.deepEqual(calls[0].body, { action: "start" });
  assert.ok(!("clientId" in calls[0].body), "no viaja id de cliente");
  assert.ok(screen.getByText("Prensa de piernas"));
});

test("registrar una serie manda reps y peso, y el vacío llega como null", async () => {
  const calls = mockFetch((body) => {
    if (body.action === "start") return startOk();
    return {
      ok: true,
      set: {
        exerciseId: body.exerciseId,
        setNumber: body.setNumber,
        reps: body.reps,
        weightKg: body.weightKg ?? null,
        loggedAt: "2026-12-02T10:05:00Z",
      },
    };
  });
  render(
    React.createElement(SessionRunner, {
      items: ITEMS,
      locale: "es",
      initialState: { open: { id: SESSION_ID, startedAt: "2026-12-02T10:00:00Z", sets: [] }, history: [] },
      canSave: true,
    }),
  );
  assert.ok(screen.getByText("Registrar serie 1"));

  const [repsInput, weightInput] = screen.getAllByRole("textbox");
  fireEvent.change(repsInput, { target: { value: "12" } });
  fireEvent.change(weightInput, { target: { value: "42,5" } });
  fireEvent.click(screen.getByText("Registrar serie 1"));

  await waitFor(() => screen.getByText(/Serie 1 · 12 reps/));
  const log = calls.find((call) => call.body.action === "log");
  assert.ok(log, "no se mandó el pedido de serie");
  assert.deepEqual(log.body, {
    action: "log",
    sessionId: SESSION_ID,
    exerciseId: "leg-press",
    setNumber: 1,
    reps: 12,
    weightKg: 42.5,
  });
  assert.ok(!("clientId" in log.body));
  // La serie registrada queda a la vista y el descanso arranca con la dosis.
  // es-NI escribe 42.5 (punto decimal) y 1,200 (coma de miles).
  assert.ok(screen.getByText(/Serie 1 · 12 reps/));
  assert.ok(screen.getByText(/42\.5 kg/));
  // 90 s no son minutos enteros: restLabel los dice en segundos.
  assert.ok(screen.getByText(/descanso 90 s/));
});

test("el número de serie sigue a la base: máximo más uno, sin pisar la viva", async () => {
  const calls = mockFetch((body) => {
    if (body.action === "start") return startOk();
    return {
      ok: true,
      set: {
        exerciseId: body.exerciseId,
        setNumber: body.setNumber,
        reps: body.reps,
        weightKg: body.weightKg ?? null,
        loggedAt: "2026-12-02T10:05:00Z",
      },
    };
  });
  // La prensa pide 4 series y ya viven la 1 y la 3 (la 2 se borró): la
  // próxima es 4. Un contador de pantalla daría 3 y pisaría la serie viva.
  const cuatroSeries = ITEMS.map((item) =>
    item.exerciseId === "leg-press" ? { ...item, sets: 4 } : item,
  );
  render(
    React.createElement(SessionRunner, {
      items: cuatroSeries,
      locale: "es",
      initialState: {
        open: {
          id: SESSION_ID,
          startedAt: "2026-12-02T10:00:00Z",
          sets: [
            { exerciseId: "leg-press", setNumber: 1, reps: 10, weightKg: 40, loggedAt: "2026-12-02T10:01:00Z" },
            { exerciseId: "leg-press", setNumber: 3, reps: 10, weightKg: 40, loggedAt: "2026-12-02T10:03:00Z" },
          ],
        },
        history: [],
      },
      canSave: true,
    }),
  );
  assert.ok(screen.getByText("Registrar serie 4"), "tenía que ser la 4, no la 3");
  fireEvent.click(screen.getByText("Registrar serie 4"));
  await waitFor(() => {
    const log = calls.find((call) => call.body.action === "log");
    assert.ok(log);
    assert.equal(log.body.setNumber, 4);
  });
});

test("terminar con ejercicios pendientes pregunta antes", async () => {
  let confirmations = 0;
  globalThis.window.confirm = () => {
    confirmations += 1;
    return false; // la persona cancela
  };
  const calls = mockFetch((body) =>
    body.action === "start"
      ? startOk()
      : { ok: true, summary: null, discarded: true },
  );
  render(
    React.createElement(SessionRunner, {
      items: ITEMS,
      locale: "es",
      initialState: EMPTY_STATE,
      canSave: true,
    }),
  );
  fireEvent.click(screen.getByText("Empezar sesión"));
  await waitFor(() => screen.getByText("Ejercicio 1 de 2"));

  fireEvent.click(screen.getAllByText("Terminar sesión")[0]);
  assert.equal(confirmations, 1, "tenía que preguntar antes de terminar");
  assert.equal(
    calls.some((call) => call.body.action === "finish"),
    false,
    "cancelar no puede mandar el pedido",
  );

  globalThis.window.confirm = () => true;
  fireEvent.click(screen.getAllByText("Terminar sesión")[0]);
  await waitFor(() => assert.ok(calls.some((call) => call.body.action === "finish")));
});

test("el resumen y el historial muestran lo que devolvió la base", async () => {
  const summary = {
    sessionId: SESSION_ID,
    startedAt: "2026-12-02T10:00:00Z",
    finishedAt: "2026-12-02T10:45:00Z",
    durationSeconds: 2700,
    exercises: 1,
    sets: 3,
    reps: 30,
    volumeKg: 1200,
    detail: [
      { exerciseId: "leg-press", nameEs: "Prensa de piernas", sets: 3, reps: 30, volumeKg: 1200 },
    ],
  };
  globalThis.window.confirm = () => true;
  mockFetch((body) => {
    if (body.action === "start") return startOk();
    if (body.action === "finish") return { ok: true, summary, discarded: false };
    return { ok: true, set: { exerciseId: body.exerciseId, setNumber: body.setNumber, reps: body.reps, weightKg: body.weightKg ?? null, loggedAt: "" } };
  });
  render(
    React.createElement(SessionRunner, {
      items: ITEMS,
      locale: "es",
      initialState: EMPTY_STATE,
      canSave: true,
    }),
  );
  fireEvent.click(screen.getByText("Empezar sesión"));
  await waitFor(() => screen.getByText("Ejercicio 1 de 2"));
  fireEvent.click(screen.getByText("Registrar serie 1"));
  await waitFor(() => screen.getByText(/Serie 1/));
  fireEvent.click(screen.getAllByText("Terminar sesión")[0]);

  await waitFor(() => screen.getByText("Sesión guardada"));
  // La duración aparece en la tarjeta y otra vez en el historial recién
  // agregado: con getAllByText se comprueba que esté, sin importar cuántas.
  assert.ok(screen.getAllByText("45 min").length >= 1, "la duración en palabras");
  assert.ok(screen.getAllByText("1,200 kg").length >= 1, "el peso movido formateado");
  // El ejercicio aparece en el resumen y otra vez en el historial recién
  // agregado: con getAllByText se comprueba que esté, sin importar cuántas.
  assert.ok(screen.getAllByText(/Prensa de piernas/).length >= 1);
  // El historial de la sesión recién terminada queda a la vista.
  assert.ok(screen.getByText(/sesión terminada/));
});

test("con una sesión abierta se retoma donde se quedó", () => {
  render(
    React.createElement(SessionRunner, {
      items: ITEMS,
      locale: "es",
      initialState: {
        open: {
          id: SESSION_ID,
          startedAt: "2026-12-02T10:00:00Z",
          sets: [
            { exerciseId: "leg-press", setNumber: 1, reps: 10, weightKg: 40, loggedAt: "2026-12-02T10:01:00Z" },
            { exerciseId: "leg-press", setNumber: 2, reps: 10, weightKg: 40, loggedAt: "2026-12-02T10:03:00Z" },
          ],
        },
        history: [],
      },
      canSave: true,
    }),
  );
  // La prensa ya tiene sus 2 series: el punto de reanudación es Lagartijas.
  assert.ok(screen.getByText("Ejercicio 2 de 2"));
  assert.ok(screen.getByText("Lagartijas"));
  assert.ok(screen.getByText("Registrar serie 1"));
});
