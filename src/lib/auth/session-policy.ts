/**
 * Cierre automático por inactividad según el rol.
 * - Administración (incluido superadmin) y caja: 15 minutos sin actividad.
 * - Entrenador y clientes: sin cierre automático; cierran sesión manualmente.
 * La regla vive en el navegador: si la pestaña no responde, el cierre ocurre al volver.
 */
export const ADMIN_CASHIER_INACTIVITY_MS = 15 * 60 * 1000;

/** Sólo administración (admin y superadmin) y caja tienen cierre automático por inactividad. */
export function inactivityLimitMs(role: "member" | "cashier" | "trainer" | "admin" | "superadmin" | null | undefined): number | null {
  return role === "admin" || role === "superadmin" || role === "cashier" ? ADMIN_CASHIER_INACTIVITY_MS : null;
}

export function isInactive(lastActivityMs: number, nowMs: number, limitMs: number | null): boolean {
  return limitMs !== null && nowMs - lastActivityMs >= limitMs;
}
