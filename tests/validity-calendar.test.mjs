import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./helpers/react-loader.mjs";

const vc = await createLoader()("lib/crm/validity-calendar.ts");

const plans = [
  { id: "pln_dia", name_es: "Pase del día", slug: "pase-del-dia", period: "session", duration_days: 1 },
  { id: "pln_semana", name_es: "Gimnasio semanal", slug: "gimnasio-semanal", period: "week", duration_days: 7 },
  { id: "pln_quincena", name_es: "Gimnasio quincenal", slug: "gimnasio-quincenal", period: "fortnight", duration_days: 15 },
  { id: "pln_mes", name_es: "Gimnasio mensual", slug: "gimnasio-mensual", period: "month", duration_days: 30 },
  { id: "pln_boxeo", name_es: "Boxeo", slug: "boxeo", period: "month", duration_days: 30, class_id: "cls_boxeo" },
];

test("sin vigencia el siguiente plan inicia hoy", () => {
  const snap = vc.resolveGymValidity(null, plans, "2026-12-16");
  assert.equal(snap.today, "2026-12-16");
  assert.equal(snap.active, null);
  assert.equal(snap.isDayPassActive, false);
  assert.equal(snap.chainEndOn, null);
  assert.equal(snap.nextStartOn, "2026-12-16");
  assert.equal(vc.describeStartOffset(snap.nextStartOn, snap.today), "hoy");
});

test("pase del día activo hoy encadena el siguiente plan para mañana", () => {
  const validity = {
    today: "2026-12-16",
    gym: { key: "gym", label: "Gimnasio", state: "active", plan_id: "pln_dia", starts_on: "2026-12-16", expires_on: "2026-12-16", days_left: 1 },
    classes: [],
    segments: [
      { id: "s1", plan_id: "pln_dia", access: "gym", class_id: null, class_name: null, started_on: "2026-12-16", expires_on: "2026-12-16", price: 60, currency: "NIO" },
    ],
  };
  const snap = vc.resolveGymValidity(validity, plans);
  assert.equal(snap.isDayPassActive, true);
  assert.equal(snap.activeTier, "day");
  assert.equal(snap.chainEndOn, "2026-12-16");
  assert.equal(snap.nextStartOn, "2026-12-17");
  assert.equal(vc.describeStartOffset(snap.nextStartOn, snap.today), "mañana");
  const week = vc.computePlanWindow(snap.nextStartOn, 7);
  assert.deepEqual(week, { startsOn: "2026-12-17", expiresOn: "2026-12-23", days: 7 });
});

test("pase del día hoy + semana ya programada encadena después de la semana", () => {
  const validity = {
    today: "2026-12-16",
    gym: { key: "gym", label: "Gimnasio", state: "active", plan_id: "pln_dia", starts_on: "2026-12-16", expires_on: "2026-12-16", days_left: 1 },
    classes: [],
    segments: [
      { id: "s2", plan_id: "pln_semana", access: "gym", class_id: null, class_name: null, started_on: "2026-12-17", expires_on: "2026-12-23", price: 210, currency: "NIO" },
      { id: "s1", plan_id: "pln_dia", access: "gym", class_id: null, class_name: null, started_on: "2026-12-16", expires_on: "2026-12-16", price: 60, currency: "NIO" },
    ],
  };
  const snap = vc.resolveGymValidity(validity, plans);
  assert.equal(snap.isDayPassActive, true);
  assert.equal(snap.upcoming.length, 1);
  assert.equal(snap.upcoming[0].startedOn, "2026-12-17");
  assert.equal(snap.nextStartOn, "2026-12-24");
});

test("mensualidad activa calcula recorridos + restantes = total y clasifica cada día", () => {
  const validity = {
    today: "2026-12-16",
    gym: { key: "gym", label: "Gimnasio", state: "active", plan_id: "pln_mes", starts_on: "2026-12-01", expires_on: "2026-12-30", days_left: 15 },
    classes: [],
    segments: [
      { id: "s1", plan_id: "pln_mes", access: "gym", class_id: null, class_name: null, started_on: "2026-12-01", expires_on: "2026-12-30", price: 650, currency: "NIO" },
    ],
  };
  const snap = vc.resolveGymValidity(validity, plans);
  assert.equal(snap.activeTier, "month");
  assert.equal(snap.isDayPassActive, false);
  assert.equal(snap.active.totalDays, 30);
  assert.equal(snap.active.elapsedDays, 15);
  assert.equal(snap.active.remainingDays, 15);
  assert.equal(snap.active.currentDay, 16);
  assert.equal(snap.nextStartOn, "2026-12-31");

  const preview = vc.computePlanWindow(snap.nextStartOn, 7);
  assert.equal(vc.classifyValidityDay("2026-11-30", snap, preview), "none");
  assert.equal(vc.classifyValidityDay("2026-12-01", snap, preview), "elapsed");
  assert.equal(vc.classifyValidityDay("2026-12-15", snap, preview), "elapsed");
  assert.equal(vc.classifyValidityDay("2026-12-16", snap, preview), "today_active");
  assert.equal(vc.classifyValidityDay("2026-12-17", snap, preview), "remaining");
  assert.equal(vc.classifyValidityDay("2026-12-30", snap, preview), "remaining");
  assert.equal(vc.classifyValidityDay("2026-12-31", snap, preview), "preview");
  assert.equal(vc.classifyValidityDay("2027-01-06", snap, preview), "preview");
  assert.equal(vc.classifyValidityDay("2027-01-07", snap, preview), "none");
});

test("primer y último día de una semana respetan límites exactos", () => {
  const seg = { id: "w", plan_id: "pln_semana", access: "gym", class_id: null, class_name: null, started_on: "2026-12-10", expires_on: "2026-12-16", price: 210, currency: "NIO" };
  const first = vc.resolveGymValidity({ today: "2026-12-10", gym: { state: "active" }, classes: [], segments: [seg] }, plans);
  assert.equal(first.active.elapsedDays, 0);
  assert.equal(first.active.remainingDays, 7);
  assert.equal(first.active.currentDay, 1);

  const last = vc.resolveGymValidity({ today: "2026-12-16", gym: { state: "active" }, classes: [], segments: [seg] }, plans);
  assert.equal(last.active.elapsedDays, 6);
  assert.equal(last.active.remainingDays, 1);
  assert.equal(last.active.currentDay, 7);
});

test("disciplinas encadenan por separado del gimnasio y no mezclan tramos", () => {
  const validity = {
    today: "2026-12-16",
    gym: { key: "gym", label: "Gimnasio", state: "none", plan_id: null, starts_on: null, expires_on: null, days_left: 0 },
    classes: [],
    segments: [
      { id: "b1", plan_id: "pln_boxeo", access: "class", class_id: "cls_boxeo", class_name: "Boxeo", started_on: "2026-12-01", expires_on: "2026-12-20", price: 734, currency: "NIO" },
    ],
  };
  const gymSnap = vc.resolveGymValidity(validity, plans);
  assert.equal(gymSnap.active, null);
  assert.equal(gymSnap.nextStartOn, "2026-12-16");

  const boxChain = vc.resolveNextClassStartOn(validity, "cls_boxeo");
  assert.equal(boxChain.nextStartOn, "2026-12-21");
});

test("fallback sin segments usa validity.gym cuando llega desde respuestas antiguas", () => {
  const validity = {
    today: "2026-12-16",
    gym: { key: "gym", label: "Gimnasio", state: "expired", plan_id: "pln_quincena", starts_on: "2026-11-20", expires_on: "2026-12-04", days_left: 0 },
    classes: [],
    segments: [],
  };
  const snap = vc.resolveGymValidity(validity, plans);
  assert.equal(snap.active, null);
  assert.equal(snap.lastExpired.tier, "fortnight");
  assert.equal(snap.lastExpired.expiresOn, "2026-12-04");
  assert.equal(snap.nextStartOn, "2026-12-16");
});

test("buildMonthCells alinea de lunes a domingo y respeta bisiestos", () => {
  // Diciembre 2026 empieza en martes -> 1 celda previa (lunes 30 nov).
  const dec = vc.buildMonthCells("2026-12");
  assert.equal(dec.length % 7, 0);
  assert.equal(dec[0].iso, "2026-11-30");
  assert.equal(dec[0].inMonth, false);
  assert.equal(dec[1].iso, "2026-12-01");
  assert.equal(dec[1].inMonth, true);
  assert.equal(dec.filter((c) => c.inMonth).length, 31);

  const feb2028 = vc.buildMonthCells("2028-02");
  assert.equal(feb2028.filter((c) => c.inMonth).length, 29);
});

test("indexVisitsByDay usa local_day y cae a America/Managua si falta", () => {
  // 2026-12-17T02:30:00Z = 2026-12-16 20:30 en Managua (UTC-6).
  const map = vc.indexVisitsByDay([
    { id: "v1", visited_at: "2026-12-17T02:30:00Z", local_day: "", source: "qr" },
    { id: "v2", visited_at: "2026-12-15T15:00:00Z", local_day: "2026-12-15", source: "manual" },
  ]);
  assert.equal(map.get("2026-12-16")?.length, 1);
  assert.equal(map.get("2026-12-15")?.length, 1);
  assert.equal(vc.countVisitsInMonth(map, "2026-12"), 2);
  assert.equal(vc.countVisitsInRange(map, "2026-12-16", "2026-12-30"), 1);
});
