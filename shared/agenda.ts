/**
 * Geometria dell'agenda: quale fascia oraria mostrare e dove cade ogni
 * appuntamento. Funzioni pure, in minuti dalla mezzanotte (ora di negozio).
 */
import type { Interval, OpeningBand, WeeklyHours } from './slots';
import { DAY_MINUTES, dayBounds, MINUTE_MS, toShopTime, type DateKey } from './time';

/** Intervallo in minuti dalla mezzanotte, fine esclusa. */
export type MinuteRange = { start: number; end: number };

const DEFAULT_WINDOW: MinuteRange = { start: 8 * 60, end: 20 * 60 };

/** La parte di un intervallo che cade in un giorno. `null` se non lo tocca. */
export function clipToDay(interval: Interval, dateKey: DateKey): MinuteRange | null {
  const day = dayBounds(dateKey);
  const start = Math.max(interval.start, day.start);
  const end = Math.min(interval.end, day.end);
  if (end <= start) return null;
  const startMinutes = toShopTime(start).minutes;
  let endMinutes = end === day.end ? DAY_MINUTES : toShopTime(end).minutes;
  // Nella notte in cui l'ora torna indietro la fine può risultare prima dell'inizio.
  if (endMinutes <= startMinutes) {
    endMinutes = Math.min(DAY_MINUTES, startMinutes + Math.round((end - start) / MINUTE_MS));
  }
  return { start: startMinutes, end: endMinutes };
}

/**
 * La fascia oraria da mostrare: copre gli orari di apertura di tutta la
 * settimana e gli appuntamenti presenti, con un'ora di margine sopra e sotto.
 * È la stessa per tutti i giorni, così cambiando giorno la griglia non salta.
 */
export function agendaWindow(weeklyHours: WeeklyHours, occupied: MinuteRange[]): MinuteRange {
  const ranges = [...weeklyHours.flat(), ...occupied];
  if (ranges.length === 0) return DEFAULT_WINDOW;
  const earliest = Math.min(...ranges.map((range) => range.start));
  const latest = Math.max(...ranges.map((range) => range.end));
  return {
    start: Math.max(0, Math.floor(earliest / 60) * 60 - 60),
    end: Math.min(DAY_MINUTES, Math.ceil(latest / 60) * 60 + 60),
  };
}

/** Le parti della finestra in cui il negozio è chiuso, da colorare in agenda. */
export function closedRanges(bands: OpeningBand[], window: MinuteRange): MinuteRange[] {
  const closed: MinuteRange[] = [];
  let cursor = window.start;
  for (const band of [...bands].sort((a, b) => a.start - b.start)) {
    const start = Math.max(band.start, window.start);
    const end = Math.min(band.end, window.end);
    if (end <= start) continue;
    if (start > cursor) closed.push({ start: cursor, end: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < window.end) closed.push({ start: cursor, end: window.end });
  return closed;
}
