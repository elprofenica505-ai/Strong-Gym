/**
 * Política de cierre automático por inactividad.
 * Decisión operativa (2026-12-17, opción 3-A): ningún rol tiene cierre
 * automático por inactividad; caja, administración, entrenadores y clientes
 * mantienen su sesión abierta hasta cerrarla manualmente.
 *
 * `isInactive` se conserva como auxiliar puro por si en el futuro se vuelve
 * a configurar un límite numérico explícito.
 */
export const ADMIN_CASHIER_INACTIVITY_MS: number | null = null;

/** Devuelve el límite de inactividad en milisegundos, o `null` si no aplica. */
export function inactivityLimitMs(
  _role: "member" | "cashier" | "trainer" | "admin" | "superadmin" | null | undefined,
): number | null {
  return _role ? ADMIN_CASHIER_INACTIVITY_MS : null;
}

export function isInactive(lastActivityMs: number, nowMs: number, limitMs: number | null): boolean {
  return limitMs !== null && nowMs - lastActivityMs >= limitMs;
}
