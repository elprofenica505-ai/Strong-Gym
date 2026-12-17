import { CAJA_MANUAL } from "./caja.ts";
import type { ManualDeck, ManualRole } from "./types.ts";

/** Manuales ya publicados e integrados en la aplicación. */
export const MANUAL_DECKS: Partial<Record<ManualRole, ManualDeck>> = {
  caja: CAJA_MANUAL,
};

export const PUBLISHED_MANUAL_ROLES: ManualRole[] = Object.keys(
  MANUAL_DECKS,
) as ManualRole[];

export function getManualDeck(role: ManualRole): ManualDeck | null {
  return MANUAL_DECKS[role] ?? null;
}

export type { ManualDeck, ManualRole, ManualSlide } from "./types.ts";
export { availableManualRoles, canReadManual, isManualRole } from "./access.ts";
