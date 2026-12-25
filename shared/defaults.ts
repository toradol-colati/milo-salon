/**
 * Valori di partenza. Sono segnaposto finché Milo non conferma servizi,
 * durate, prezzi e orari: tutto si modifica dalle Impostazioni dell'app.
 */
import type { WeeklyHours } from './slots';

const MORNING = { start: 9 * 60, end: 13 * 60 };
const AFTERNOON = { start: 15 * 60, end: 19 * 60 + 30 };

export const DEFAULT_WEEKLY_HOURS: WeeklyHours = [
  [MORNING, AFTERNOON],
  [MORNING, AFTERNOON],
  [MORNING, AFTERNOON],
  [MORNING, AFTERNOON],
  [MORNING, AFTERNOON],
  [MORNING, AFTERNOON],
  [],
];

export const DEFAULT_SETTINGS = {
  shopName: 'Milo Salon',
  address: '',
  phone: '',
  slotStepMinutes: 15,
  minAdvanceMinutes: 60,
  cancellationNoticeMinutes: 180,
  bookingHorizonDays: 30,
  maxFutureBookingsPerClient: 2,
  weeklyHours: DEFAULT_WEEKLY_HOURS,
};

/** Quante ore prima parte il promemoria, finché Milo non sceglie diversamente. */
export const DEFAULT_REMINDER_HOURS = 24;

export const DEFAULT_SERVICES = [
  { name: 'Taglio', durationMinutes: 30 },
  { name: 'Taglio + barba', durationMinutes: 45 },
  { name: 'Barba', durationMinutes: 20 },
  { name: 'Taglio bambino', durationMinutes: 20 },
];

export const SLOT_STEP_OPTIONS = [5, 10, 15, 20, 30, 60];

/** Durata massima di un appuntamento. Serve anche a limitare le letture quando si cercano sovrapposizioni. */
export const MAX_APPOINTMENT_MINUTES = 8 * 60;

/** Lunghezza minima di una password: la controlla il server, l'app la dice prima di salvare. */
export const MIN_PASSWORD_LENGTH = 10;

/** Per quanti giorni si conserva il registro delle attività. */
export const AUDIT_RETENTION_DAYS = 365;

/**
 * Per quanti giorni ci si ricorda che chi ha cancellato l'account prenotava
 * solo chiamando. È una proposta: la durata la conferma chi risponde dei dati.
 * Compare nell'informativa (shared/privacy.ts), che si aggiorna da sola.
 */
export const RESTRICTION_KEEP_DAYS = 180;

/** Per quanti giorni una scheda eliminata resta nel cestino prima di sparire per sempre. */
export const TRASH_DAYS = 30;
