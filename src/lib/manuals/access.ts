import type { ManualRole } from "./types.ts";

export interface ManualViewerUser {
  role: unknown;
  mfa?: unknown;
}

const ALL_MANUAL_ROLES: readonly ManualRole[] = [
  "caja",
  "cliente",
  "entrenador",
  "administrador",
];

/**
 * Control de acceso estricto (fail-closed) para leer o descargar un manual.
 * - `admin` y `superadmin` con MFA verificado pueden consultar todos los manuales.
 * - `cashier` con MFA verificado solo accede a `caja`.
 * - `trainer` con MFA verificado solo accede a `entrenador`.
 * - `member` autenticado (sin requisito MFA de panel) solo accede a `cliente`.
 * - En `demo` se habilitan los manuales de demostración disponibles.
 */
export function canReadManual(
  user: ManualViewerUser | null | undefined,
  role: ManualRole,
  demo = false,
): boolean {
  if (demo) return true;
  if (!user) return false;
  if (user.role === "admin" || user.role === "superadmin") {
    return user.mfa === "ok";
  }
  if (user.role === "cashier") {
    return user.mfa === "ok" && role === "caja";
  }
  if (user.role === "trainer") {
    return user.mfa === "ok" && role === "entrenador";
  }
  if (user.role === "member") {
    return role === "cliente";
  }
  return false;
}

/** Devuelve los roles de manual autorizados para el usuario dentro de `published`. */
export function availableManualRoles(
  user: ManualViewerUser | null | undefined,
  published: readonly ManualRole[] = ALL_MANUAL_ROLES,
  demo = false,
): ManualRole[] {
  return published.filter((role) => canReadManual(user, role, demo));
}

export function isManualRole(value: string): value is ManualRole {
  return (ALL_MANUAL_ROLES as readonly string[]).includes(value);
}
