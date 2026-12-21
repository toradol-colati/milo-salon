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

export const DEFAULT_SERVICES = [
  { name: 'Taglio', durationMinutes: 30 },
  { name: 'Taglio + barba', durationMinutes: 45 },
  { name: 'Barba', durationMinutes: 20 },
  { name: 'Taglio bambino', durationMinutes: 20 },
];

export const SLOT_STEP_OPTIONS = [5, 10, 15, 20, 30, 60];

/** Durata massima di un appuntamento. Serve anche a limitare le letture quando si cercano sovrapposizioni. */
export const MAX_APPOINTMENT_MINUTES = 8 * 60;

/** Quanti clienti mostra la rubrica quando non si cerca nulla: oltre, serve la ricerca. */
export const CLIENT_LIST_LIMIT = 200;
