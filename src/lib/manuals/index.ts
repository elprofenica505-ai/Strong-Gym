import { ADMINISTRADOR_MANUAL } from "./administrador.ts";
import { CAJA_MANUAL } from "./caja.ts";
import { CLIENTE_MANUAL } from "./cliente.ts";
import { ENTRENADOR_MANUAL } from "./entrenador.ts";
import type { ManualDeck, ManualRole } from "./types.ts";

/** Manuales ya publicados e integrados en la aplicación. */
export const MANUAL_DECKS: Record<ManualRole, ManualDeck> = {
  administrador: ADMINISTRADOR_MANUAL,
  caja: CAJA_MANUAL,
  entrenador: ENTRENADOR_MANUAL,
  cliente: CLIENTE_MANUAL,
};

export const PUBLISHED_MANUAL_ROLES: ManualRole[] = [
  "administrador",
  "caja",
  "entrenador",
  "cliente",
];

export function getManualDeck(role: ManualRole): ManualDeck | null {
  return MANUAL_DECKS[role] ?? null;
}

export type { ManualDeck, ManualRole, ManualSlide } from "./types.ts";
export { availableManualRoles, canReadManual, isManualRole } from "./access.ts";
