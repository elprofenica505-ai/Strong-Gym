import "server-only";

import { getPlans } from "@/lib/data/queries";
import { DEMO_MODE, CONFIGURATION_UNAVAILABLE } from "@/lib/supabase/env";

/**
 * Plan/membresía que se puede comprar en el checkout online.
 * `priceNio` es el precio que fija la base (`plan_validity_terms`); el
 * navegador nunca decide el precio del plan.
 */
export interface PlanVenta {
  id: string;
  slug: string;
  name: string;
  priceNio: number;
  period: "month" | "week" | "fortnight" | "session";
}

/** Planes de ejemplo para el modo demo de sólo lectura. */
const DEMO_PLANES: PlanVenta[] = [
  { id: "demo-plan-m", slug: "gimnasio-mensual", name: "Gimnasio mensual", priceNio: 2500, period: "month" },
  { id: "demo-plan-s", slug: "gimnasio-semanal", name: "Gimnasio semanal", priceNio: 900, period: "week" },
];

/** Convierte `price_nio` (puede ser texto o número) a número, si es válido. */
function precioNio(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return amount;
}

/**
 * Planes activos con precio NIO publicado, para el selector del checkout.
 * El backend (`embudo_crear_orden` + `plan_validity_terms`) rechazaría con
 * `PLAN_NO_DISPONIBLE` cualquier plan sin precio NIO, así que acá ya se
 * filtra para no ofrecer lo que no se puede comprar online.
 */
export async function getPlansVenta(locale: "es" | "en"): Promise<PlanVenta[]> {
  if (CONFIGURATION_UNAVAILABLE || DEMO_MODE) return DEMO_PLANES;

  try {
    const plans = await getPlans();
    return plans
      .map((plan) => {
        const priceNio = precioNio(plan.price_nio);
        if (!priceNio) return null;
        return {
          id: plan.id,
          slug: plan.slug,
          name: locale === "es" ? plan.name_es : plan.name_en,
          priceNio,
          period: plan.period,
        } as PlanVenta;
      })
      .filter((p): p is PlanVenta => p !== null);
  } catch {
    return DEMO_PLANES;
  }
}
