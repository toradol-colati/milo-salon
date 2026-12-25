import type { Id } from '@convex/_generated/dataModel';

/**
 * Ciò che il cliente ha scelto prima di registrarsi o accedere: servizio e
 * orario restano qui mentre passa dalle altre schermate, e li ritrova.
 */
type Draft = { serviceId: Id<'services'>; start: number | null };

let draft: Draft | null = null;

export function readBookingDraft(): Draft | null {
  return draft;
}

export function saveBookingDraft(next: Draft | null) {
  draft = next;
}

/** Nome e telefono scritti registrandosi: il profilo si completa da solo al primo accesso. */
export type PendingProfile = { name: string; phone: string; privacyVersion: string };

let pendingProfile: PendingProfile | null = null;

export function readPendingProfile(): PendingProfile | null {
  return pendingProfile;
}

export function savePendingProfile(next: PendingProfile | null) {
  pendingProfile = next;
}
