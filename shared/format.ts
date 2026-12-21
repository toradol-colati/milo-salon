/**
 * Testi in italiano per date, orari, durate e prezzi.
 * Niente `Intl`: vedi il commento in `time.ts`.
 */
import { addDays, parseDateKey, toShopTime, weekdayOf, type DateKey } from './time';

export const WEEKDAYS = [
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato',
  'domenica',
] as const;

export const WEEKDAYS_SHORT = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'] as const;

export const MONTHS = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
] as const;

export const MONTHS_SHORT = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
] as const;

export function capitalize(text: string): string {
  return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);
}

/** 570 → "9:30" */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours}:${rest < 10 ? '0' : ''}${rest}`;
}

/** Istante UTC → "9:30" in ora di negozio. */
export function formatTime(utcMs: number): string {
  return formatMinutes(toShopTime(utcMs).minutes);
}

/** "9:00 – 9:30" */
export function formatTimeRange(startMs: number, endMs: number): string {
  return `${formatTime(startMs)} – ${formatTime(endMs)}`;
}

/** "Lunedì 14 dicembre" */
export function formatDateLong(dateKey: DateKey): string {
  const { month, day } = parseDateKey(dateKey);
  return `${capitalize(WEEKDAYS[weekdayOf(dateKey)])} ${day} ${MONTHS[month - 1]}`;
}

/** "lun 14 dic" */
export function formatDateShort(dateKey: DateKey): string {
  const { month, day } = parseDateKey(dateKey);
  return `${WEEKDAYS_SHORT[weekdayOf(dateKey)]} ${day} ${MONTHS_SHORT[month - 1]}`;
}

/** "14 dicembre" */
export function formatDayMonth(dateKey: DateKey): string {
  const { month, day } = parseDateKey(dateKey);
  return `${day} ${MONTHS[month - 1]}`;
}

/** Da lunedì a domenica: "14 – 20 dicembre", oppure "28 dic – 3 gen" a cavallo di due mesi. */
export function formatWeekRange(weekStart: DateKey): string {
  const first = parseDateKey(weekStart);
  const last = parseDateKey(addDays(weekStart, 6));
  if (first.month === last.month) {
    return `${first.day} – ${last.day} ${MONTHS[first.month - 1]}`;
  }
  return `${first.day} ${MONTHS_SHORT[first.month - 1]} – ${last.day} ${MONTHS_SHORT[last.month - 1]}`;
}

/** Periodo tra due giorni compresi: "24 dicembre", "24 – 27 dicembre", "28 dic – 3 gen". */
export function formatDateSpan(from: DateKey, to: DateKey): string {
  if (from === to) return formatDayMonth(from);
  const first = parseDateKey(from);
  const last = parseDateKey(to);
  if (first.month === last.month && first.year === last.year) {
    return `${first.day} – ${last.day} ${MONTHS[first.month - 1]}`;
  }
  return `${first.day} ${MONTHS_SHORT[first.month - 1]} – ${last.day} ${MONTHS_SHORT[last.month - 1]}`;
}

/** "14 dicembre 2026" */
export function formatDateFull(dateKey: DateKey): string {
  const { year, month, day } = parseDateKey(dateKey);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** "Dicembre 2026" */
export function formatMonthYear(dateKey: DateKey): string {
  const { year, month } = parseDateKey(dateKey);
  return `${capitalize(MONTHS[month - 1])} ${year}`;
}

/**
 * Istante UTC → "lun 14 dic, 9:30". Se si indica l'anno in corso, le date di
 * un altro anno lo mostrano: "lun 14 dic 2025, 9:30".
 */
export function formatDateTime(utcMs: number, currentYear?: number): string {
  const shopTime = toShopTime(utcMs);
  const year = currentYear !== undefined && shopTime.year !== currentYear ? ` ${shopTime.year}` : '';
  return `${formatDateShort(shopTime.dateKey)}${year}, ${formatMinutes(shopTime.minutes)}`;
}

/** 45 → "45 min", 90 → "1 h 30 min" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** 1800 → "€ 18", 1850 → "€ 18,50". Senza prezzo: "prezzo da definire". */
export function formatPrice(priceCents: number | undefined): string {
  if (priceCents === undefined) return 'prezzo da definire';
  const euros = Math.floor(priceCents / 100);
  const cents = priceCents % 100;
  return cents === 0 ? `€ ${euros}` : `€ ${euros},${cents < 10 ? '0' : ''}${cents}`;
}

/** "18", "18,5", "18.50" → centesimi. Stringa vuota → `undefined`. Non valido → `null`. */
export function parsePrice(text: string): number | undefined | null {
  const cleaned = text.replace(/€/g, '').trim().replace(',', '.');
  if (cleaned === '') return undefined;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** Centesimi → testo da mettere in un campo di modifica: 1850 → "18,50". */
export function priceToInput(priceCents: number | undefined): string {
  if (priceCents === undefined) return '';
  const euros = Math.floor(priceCents / 100);
  const cents = priceCents % 100;
  return cents === 0 ? String(euros) : `${euros},${cents < 10 ? '0' : ''}${cents}`;
}
