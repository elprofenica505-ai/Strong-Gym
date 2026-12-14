import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Mi cuenta muestra el plan al cliente, pero reserva la calculadora para staff", () => {
  const account = source("src/app/[locale]/mi-cuenta/page.tsx");
  const calculator = source("src/components/nutrition/nutrition-calculator.tsx");

  assert.match(account, /NutritionCalculator mode="client"/);
  assert.match(account, /Tu plan nutricional y rutina/);
  assert.match(calculator, /const canCalc = mode === "staff" && data\.can_edit/);
  assert.match(calculator, /Tu entrenador o la administración prepararán tu plan/);
  assert.match(calculator, /\{canCalc && \(!plan \|\| showForm\) && \(/);
  assert.doesNotMatch(calculator, /Cuestionario de actividad física|PARQ_QUESTIONS_ES|action: "self"/);
});

test("la API no acepta auto-cálculo de cliente y el RPC se revoca en SQL", () => {
  const api = source("src/app/api/nutrition/route.ts");
  const migration = source("supabase/migrations/00114_nutrition_plans_staff_only.sql");

  assert.doesNotMatch(api, /z\.literal\("self"\)|nutrition_self_calculate/);
  assert.match(api, /nutrition_save/);
  assert.match(migration, /revoke all on function public\.nutrition_self_calculate/i);
  assert.match(migration, /from public, anon, authenticated/i);
});
