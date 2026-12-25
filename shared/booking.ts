/**
 * Regole della prenotazione da parte dei clienti. Funzioni pure: il server le
 * usa per decidere, l'app per spiegare prima di chiedere.
 */
import { addDays, dateKeyOf, MINUTE_MS, type DateKey } from './time';

export type BookingRules = {
  minAdvanceMinutes: number;
  cancellationNoticeMinutes: number;
  bookingHorizonDays: number;
};

/** Il primo istante che un cliente può prenotare adesso. */
export function earliestStart(now: number, rules: BookingRules): number {
  return now + rules.minAdvanceMinutes * MINUTE_MS;
}

/** L'ultimo giorno prenotabile, compreso. */
export function lastBookableDay(now: number, rules: BookingRules): DateKey {
  return addDays(dateKeyOf(now), rules.bookingHorizonDays);
}

/** Vero se il cliente è ancora in tempo per disdire o spostare da solo. */
export function canStillChange(start: number, now: number, rules: BookingRules): boolean {
  return start > now && start - now >= rules.cancellationNoticeMinutes * MINUTE_MS;
}

/** Vero se, per le troppe assenze, questo cliente prenota solo chiamando. */
export function overNoShowLimit(noShowCount: number, limit: number | undefined): boolean {
  return limit !== undefined && limit > 0 && noShowCount >= limit;
}

/** Ciò che serve prima di aprire le prenotazioni ai clienti. */
export type BookingRequirements = {
  address: string;
  phone: string;
  legalName?: string;
  privacyEmail?: string;
  retentionMonths?: number;
  emailReady: boolean;
};

/**
 * Cosa manca per aprire le prenotazioni. Vuoto: si può aprire. Chi si registra
 * deve sapere chi tiene i suoi dati e per quanto, deve poter chiamare il
 * negozio, e senza email non riceverebbe il codice per entrare.
 */
export function missingForBooking(input: BookingRequirements): string[] {
  const missing: string[] = [];
  if (input.address === '') missing.push('indirizzo del negozio');
  if (input.phone === '') missing.push('telefono del negozio');
  if (!input.legalName) missing.push('titolare dei dati');
  if (!input.privacyEmail) missing.push('email per le richieste sulla privacy');
  if (!input.retentionMonths) missing.push('per quanto conservare le schede');
  if (!input.emailReady) missing.push('servizio di invio delle email');
  return missing;
}
