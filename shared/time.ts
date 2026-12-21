/**
 * Orario del negozio (Europe/Rome).
 *
 * Gli istanti si salvano sempre come millisecondi UTC. Questo modulo converte
 * tra istante UTC e "ora di negozio" (data + minuti dalla mezzanotte) senza
 * usare `Intl`, così il risultato è identico sul server Convex, nel browser e
 * su Hermes (iOS/Android), dove il supporto ai fusi orari cambia da un
 * dispositivo all'altro.
 *
 * La regola è quella dell'Unione Europea: l'ora legale inizia l'ultima
 * domenica di marzo alle 01:00 UTC e finisce l'ultima domenica di ottobre alle
 * 01:00 UTC. I test la confrontano con il database dei fusi orari di Node.
 * Se l'UE abolisce il cambio dell'ora, va aggiornata solo `shopOffsetMinutes`.
 */

export const MINUTE_MS = 60_000;
export const DAY_MINUTES = 24 * 60;

/** Giorno di calendario del negozio, nel formato `YYYY-MM-DD`. */
export type DateKey = string;

export type ShopTime = {
  dateKey: DateKey;
  year: number;
  /** 1 = gennaio … 12 = dicembre */
  month: number;
  day: number;
  /** 0 = lunedì … 6 = domenica */
  weekday: number;
  /** Minuti trascorsi dalla mezzanotte, ora di negozio. */
  minutes: number;
};

/** Istante UTC dell'ultima domenica del mese, alle 01:00 UTC. */
function lastSundayAt1Utc(year: number, monthIndex: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  return Date.UTC(year, monthIndex, lastDay.getUTCDate() - lastDay.getUTCDay(), 1);
}

/** Differenza in minuti tra ora di negozio e UTC: 60 (solare) o 120 (legale). */
export function shopOffsetMinutes(utcMs: number): number {
  const year = new Date(utcMs).getUTCFullYear();
  const isSummerTime = utcMs >= lastSundayAt1Utc(year, 2) && utcMs < lastSundayAt1Utc(year, 9);
  return isSummerTime ? 120 : 60;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function makeDateKey(year: number, month: number, day: number): DateKey {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateKey(dateKey: DateKey): { year: number; month: number; day: number } {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) {
    throw new Error(`Data non valida: ${dateKey}`);
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function isValidDateKey(dateKey: string): boolean {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Converte un istante UTC nell'ora di negozio. */
export function toShopTime(utcMs: number): ShopTime {
  const local = new Date(utcMs + shopOffsetMinutes(utcMs) * MINUTE_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const day = local.getUTCDate();
  return {
    dateKey: makeDateKey(year, month, day),
    year,
    month,
    day,
    weekday: (local.getUTCDay() + 6) % 7,
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/**
 * Converte data + minuti dalla mezzanotte (ora di negozio) in un istante UTC.
 *
 * Nelle due notti del cambio dell'ora un orario può non esistere (marzo, tra
 * le 2:00 e le 3:00) o esistere due volte (ottobre). Nel primo caso si passa
 * all'ora successiva, nel secondo si sceglie la prima occorrenza. `minutes`
 * può valere 1440 per indicare la mezzanotte di fine giornata.
 */
export function fromShopTime(dateKey: DateKey, minutes: number): number {
  const { year, month, day } = parseDateKey(dateKey);
  const wallClockAsUtc = Date.UTC(year, month - 1, day) + minutes * MINUTE_MS;
  for (const offset of [120, 60]) {
    const candidate = wallClockAsUtc - offset * MINUTE_MS;
    if (shopOffsetMinutes(candidate) === offset) {
      return candidate;
    }
  }
  return wallClockAsUtc - 60 * MINUTE_MS;
}

export function dateKeyOf(utcMs: number): DateKey {
  return toShopTime(utcMs).dateKey;
}

/** Inizio e fine (esclusa) di un giorno di negozio, come istanti UTC. */
export function dayBounds(dateKey: DateKey): { start: number; end: number } {
  return { start: fromShopTime(dateKey, 0), end: fromShopTime(addDays(dateKey, 1), 0) };
}

export function addDays(dateKey: DateKey, days: number): DateKey {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return makeDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Giorni di calendario da `from` a `to` (positivo se `to` viene dopo). */
export function diffDays(from: DateKey, to: DateKey): number {
  const a = parseDateKey(from);
  const b = parseDateKey(to);
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  );
}

/** 0 = lunedì … 6 = domenica */
export function weekdayOf(dateKey: DateKey): number {
  const { year, month, day } = parseDateKey(dateKey);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

/** Il lunedì della settimana che contiene `dateKey`. */
export function startOfWeek(dateKey: DateKey): DateKey {
  return addDays(dateKey, -weekdayOf(dateKey));
}

export function firstOfMonth(dateKey: DateKey): DateKey {
  const { year, month } = parseDateKey(dateKey);
  return makeDateKey(year, month, 1);
}

export function addMonths(dateKey: DateKey, months: number): DateKey {
  const { year, month } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return makeDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}

export function daysInMonth(dateKey: DateKey): number {
  const { year, month } = parseDateKey(dateKey);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
