import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_TRAINER_SHIFT_SETTINGS,
  classifyMomentShift,
  daysSinceDate,
  evaluateThermometerStatus,
  formatMeasuredAgo,
  formatShiftRange,
  formatTime12h,
  getManaguaDateParts,
  isShiftConflictLikely,
  needsMeasurementFollowUp,
  normalizeTimeHHMM,
  oppositeShift,
  rowToShiftSettings,
  validateShiftSettings,
} from "../src/lib/trainers/shift-control.ts";

// Helper: construye un Date a partir de una hora local de Managua (UTC-6 todo el año).
function managua(isoLocal) {
  return new Date(`${isoLocal}-06:00`);
}

test("defaults: mañana 06:00–13:00, tarde 13:00–21:00, solo lunes a viernes", () => {
  assert.deepEqual(DEFAULT_TRAINER_SHIFT_SETTINGS, {
    morningStart: "06:00",
    morningEnd: "13:00",
    eveningStart: "13:00",
    eveningEnd: "21:00",
    applySaturdays: false,
  });
  assert.equal(formatTime12h("06:00"), "6:00 a. m.");
  assert.equal(formatTime12h("13:00"), "1:00 p. m.");
  assert.equal(formatShiftRange(DEFAULT_TRAINER_SHIFT_SETTINGS, "morning"), "6:00 a. m. – 1:00 p. m.");
  assert.equal(oppositeShift("morning"), "evening");
  assert.equal(oppositeShift("evening"), "morning");
});

test("clasificación usa intervalos semiabiertos [inicio, fin) y respeta sábado/domingo", () => {
  const cfg = DEFAULT_TRAINER_SHIFT_SETTINGS;
  // Lunes 2026-12-14
  assert.equal(classifyMomentShift(managua("2026-12-14T05:59:00"), cfg), null);
  assert.equal(classifyMomentShift(managua("2026-12-14T06:00:00"), cfg), "morning");
  assert.equal(classifyMomentShift(managua("2026-12-14T12:59:59"), cfg), "morning");
  // Frontera exacta 13:00 pertenece únicamente al turno vespertino
  assert.equal(classifyMomentShift(managua("2026-12-14T13:00:00"), cfg), "evening");
  assert.equal(classifyMomentShift(managua("2026-12-14T16:02:00"), cfg), "evening");
  assert.equal(classifyMomentShift(managua("2026-12-14T20:59:59"), cfg), "evening");
  assert.equal(classifyMomentShift(managua("2026-12-14T21:00:00"), cfg), null);

  // Sábado 2026-12-19: inactivo por defecto, activo si applySaturdays=true
  assert.equal(classifyMomentShift(managua("2026-12-19T10:00:00"), cfg), null);
  assert.equal(
    classifyMomentShift(managua("2026-12-19T10:00:00"), { ...cfg, applySaturdays: true }),
    "morning",
  );

  // Domingo 2026-12-20: nunca aplica
  assert.equal(
    classifyMomentShift(managua("2026-12-20T10:00:00"), { ...cfg, applySaturdays: true }),
    null,
  );
});

test("pausa de mediodía (06:00–12:00 y 14:00–21:00) devuelve null en el hueco", () => {
  const cfg = {
    morningStart: "06:00",
    morningEnd: "12:00",
    eveningStart: "14:00",
    eveningEnd: "21:00",
    applySaturdays: false,
  };
  assert.equal(classifyMomentShift(managua("2026-12-15T11:59:00"), cfg), "morning");
  assert.equal(classifyMomentShift(managua("2026-12-15T12:30:00"), cfg), null);
  assert.equal(classifyMomentShift(managua("2026-12-15T14:00:00"), cfg), "evening");
});

test("getManaguaDateParts extrae día, hora HH:MM y día ISO correctamente", () => {
  // Jueves 2026-12-17 16:02 Managua = 22:02 UTC
  const parts = getManaguaDateParts(new Date("2026-12-17T22:02:00Z"));
  assert.equal(parts.localDay, "2026-12-17");
  assert.equal(parts.localTime, "16:02");
  assert.equal(parts.minutes, 16 * 60 + 2);
  assert.equal(parts.isoWeekday, 4);
});

test("validateShiftSettings rechaza rangos invertidos o traslapados y acepta contiguos", () => {
  assert.equal(validateShiftSettings(DEFAULT_TRAINER_SHIFT_SETTINGS).ok, true);
  assert.equal(
    validateShiftSettings({
      morningStart: "06:00",
      morningEnd: "14:00",
      eveningStart: "13:00",
      eveningEnd: "21:00",
      applySaturdays: false,
    }).ok,
    false,
  );
  assert.equal(
    validateShiftSettings({
      morningStart: "12:00",
      morningEnd: "06:00",
      eveningStart: "13:00",
      eveningEnd: "21:00",
      applySaturdays: false,
    }).ok,
    false,
  );
  assert.equal(
    validateShiftSettings({
      morningStart: "06:00",
      morningEnd: "12:00",
      eveningStart: "21:00",
      eveningEnd: "21:00",
      applySaturdays: false,
    }).ok,
    false,
  );
  assert.equal(normalizeTimeHHMM("06:30:00", "06:00"), "06:30");
  assert.deepEqual(
    rowToShiftSettings({
      morning_start: "06:30:00",
      morning_end: "12:30:00",
      evening_start: "14:00:00",
      evening_end: "20:30:00",
      apply_saturdays: true,
    }),
    {
      morningStart: "06:30",
      morningEnd: "12:30",
      eveningStart: "14:00",
      eveningEnd: "20:30",
      applySaturdays: true,
    },
  );
});

test("aviso preventivo de patrón de 30 días y termómetro mensual", () => {
  // Pocas visitas (<3): no dispara aviso
  assert.equal(
    isShiftConflictLikely({ morning: 0, evening: 2, other: 0, totalClassified: 2 }, "evening").likely,
    false,
  );
  // 8 de 10 en tarde, entrenador vespertino (Juan) → sí avisa
  assert.deepEqual(
    isShiftConflictLikely({ morning: 2, evening: 8, other: 1, totalClassified: 10 }, "evening"),
    { sameShift: 8, total: 10, likely: true },
  );
  // Mismo socio (Ana) con entrenador matutino → no avisa
  assert.equal(
    isShiftConflictLikely({ morning: 2, evening: 8, other: 1, totalClassified: 10 }, "morning").likely,
    false,
  );

  // Termómetro: 12 mañana, 2 tarde → normal
  assert.equal(evaluateThermometerStatus(2, 12, 0), "normal");
  // 0 mañana, 14 tarde → revisar
  assert.equal(evaluateThermometerStatus(14, 0, 0), "revisar");
  // 3 ediciones en pleno turno → revisar aunque pocas entradas
  assert.equal(evaluateThermometerStatus(1, 5, 3), "revisar");
  // 1 entrada en mismo turno aislada → normal
  assert.equal(evaluateThermometerStatus(1, 0, 0), "normal");
});

test("aislamiento: ningún archivo nuevo de turnos lee el bot técnico de Telegram", () => {
  for (const rel of [
    "../src/lib/trainers/shift-control.ts",
    "../src/lib/trainers/shift-control-server.ts",
    "../src/components/admin/trainer-shift-control.tsx",
    "../src/lib/alerts/dispatch.ts",
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.equal(/\bTELEGRAM_BOT_TOKEN\b/.test(src), false, `${rel} no debe leer TELEGRAM_BOT_TOKEN`);
    assert.equal(/\bTELEGRAM_CHAT_ID\b/.test(src), false, `${rel} no debe leer TELEGRAM_CHAT_ID`);
  }
});

test("cálculo de días sin medir y etiquetas legibles para piso", () => {
  assert.equal(daysSinceDate(null, "2026-12-17"), null);
  assert.equal(daysSinceDate("2026-12-17", "2026-12-17"), 0);
  assert.equal(daysSinceDate("2026-11-17", "2026-12-17"), 30);
  assert.equal(daysSinceDate("2026-11-01", "2026-12-17"), 46);
  assert.equal(needsMeasurementFollowUp(null, "2026-12-17"), true);
  assert.equal(needsMeasurementFollowUp("2026-11-18", "2026-12-17"), false);
  assert.equal(needsMeasurementFollowUp("2026-11-17", "2026-12-17"), true);
  assert.equal(formatMeasuredAgo(null, "2026-12-17"), "Sin medir todavía");
  assert.equal(formatMeasuredAgo("2026-12-17", "2026-12-17"), "Medido hoy");
  assert.equal(formatMeasuredAgo("2026-12-16", "2026-12-17"), "Medido ayer");
  assert.equal(formatMeasuredAgo("2026-12-10", "2026-12-17"), "Medido hace 7 días");
  assert.equal(formatMeasuredAgo("2026-11-01", "2026-12-17"), "Sin medir hace 46 días");
});
