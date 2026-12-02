import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDuration,
  formatSessionDate,
  formatVolume,
  missingSets,
  nextSetNumber,
  parseDefaultReps,
  resumeIndex,
  setsForExercise,
} from "../src/lib/exercises/session-flow.ts";

/**
 * Reglas puras de la sesión guiada (EX-09).
 *
 * Son las que deciden qué serie sigue, qué ejercicio falta y cómo se muestra
 * el resumen. Si una de estas se equivoca, la pantalla registra series mal o
 * salta ejercicios: por eso viven sin base ni navegador y se prueban solas.
 */

const set = (exerciseId, setNumber, reps = 10, weightKg = 40) => ({
  exerciseId,
  setNumber,
  reps,
  weightKg,
  loggedAt: "2026-12-02T10:00:00Z",
});

test("las series de un ejercicio salen ordenadas por número", () => {
  const sets = [set("a", 3), set("a", 1), set("b", 1), set("a", 2)];
  assert.deepEqual(
    setsForExercise(sets, "a").map((item) => item.setNumber),
    [1, 2, 3],
  );
  assert.equal(setsForExercise(sets, "b").length, 1);
  assert.equal(setsForExercise(sets, "nada").length, 0);
});

test("la próxima serie es el máximo más uno, no la cantidad más uno", () => {
  // Con las series 1, 2 y 4 (se borró la 3), cantidad + 1 daría 3 y pisaría
  // la serie 3 viva si existiera… y con 1, 2, 3 daría 4, que está bien. El
  // máximo + 1 nunca pisa una serie existente.
  assert.equal(nextSetNumber([], "a"), 1);
  assert.equal(nextSetNumber([set("a", 1)], "a"), 2);
  assert.equal(nextSetNumber([set("a", 1), set("a", 2), set("a", 4)], "a"), 5);
  // Las series de otro ejercicio no cuentan.
  assert.equal(nextSetNumber([set("b", 7)], "a"), 1);
});

test("faltan series según la dosis guardada, y sin dosis basta una", () => {
  assert.equal(missingSets({ exerciseId: "a", sets: 4 }, []), 4);
  assert.equal(missingSets({ exerciseId: "a", sets: 4 }, [set("a", 1), set("a", 2)]), 2);
  assert.equal(missingSets({ exerciseId: "a", sets: 4 }, [set("a", 1), set("a", 2), set("a", 3), set("a", 4)]), 0);
  // Series libres: nadie dijo cuántas, con una queda registrado que se hizo.
  assert.equal(missingSets({ exerciseId: "a", sets: null }, []), 1);
  assert.equal(missingSets({ exerciseId: "a", sets: null }, [set("a", 1), set("a", 2)]), 0);
  // Pedir más de la dosis no deja el ejercicio «pendiente para siempre».
  assert.equal(missingSets({ exerciseId: "a", sets: 2 }, [set("a", 1), set("a", 2), set("a", 3)]), 0);
});

test("retomar la sesión va al primer ejercicio que falta", () => {
  const items = [
    { exerciseId: "a", sets: 2 },
    { exerciseId: "b", sets: 2 },
    { exerciseId: "c", sets: null },
  ];
  assert.equal(resumeIndex(items, []), 0);
  assert.equal(resumeIndex(items, [set("a", 1), set("a", 2)]), 1);
  assert.equal(resumeIndex(items, [set("a", 1), set("a", 2), set("b", 1)]), 1);
  // Todos hechos: queda en el último para poder terminar.
  assert.equal(
    resumeIndex(items, [set("a", 1), set("a", 2), set("b", 1), set("b", 2), set("c", 1)]),
    2,
  );
  assert.equal(resumeIndex([], []), 0);
});

test("la repeticiones por defecto sólo precargan números, no unidades", () => {
  assert.equal(parseDefaultReps("12"), "12");
  assert.equal(parseDefaultReps("8-10"), "8");
  assert.equal(parseDefaultReps(" 15 "), "15");
  // «30 s» y «10 min» no son repeticiones: rellenar sería mentir.
  assert.equal(parseDefaultReps("30 s"), "");
  assert.equal(parseDefaultReps("10 min"), "");
  assert.equal(parseDefaultReps(null), "");
  assert.equal(parseDefaultReps(""), "");
  assert.equal(parseDefaultReps("abc"), "");
});

test("la duración se dice en palabras", () => {
  assert.equal(formatDuration(0), "0 min");
  assert.equal(formatDuration(45), "1 min");
  assert.equal(formatDuration(45 * 60), "45 min");
  assert.equal(formatDuration(60 * 60), "1 h");
  assert.equal(formatDuration(65 * 60), "1 h 5 min");
  assert.equal(formatDuration(120 * 60), "2 h");
  // Una duración rara de la base no se convierte en negativo.
  assert.equal(formatDuration(-10), "0 min");
});

test("el peso se formatea con el número de Nicaragua", () => {
  assert.equal(formatVolume(0), "0");
  assert.equal(formatVolume(40), "40");
  assert.equal(formatVolume(1240.55), "1,240.6");
  assert.equal(formatVolume(-5), "0");
});

test("la fecha de la sesión sale en el huso del gimnasio", () => {
  const text = formatSessionDate("2026-12-02T15:05:00Z");
  // 15:05 UTC = 9:05 a. m. en Managua (UTC-6), 2 de diciembre de 2026.
  assert.match(text, /2026/);
  assert.match(text, /dic/);
  assert.match(text, /9:05/);
  assert.equal(formatSessionDate("no-es-fecha"), "");
});
