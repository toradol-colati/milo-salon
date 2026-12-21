/**
 * Calcolo degli orari liberi. Funzioni pure, usate sia dal server (per
 * controllare una prenotazione) sia dall'app (per mostrare gli slot).
 */
import { DAY_MINUTES, fromShopTime, weekdayOf, type DateKey } from './time';

/** Intervallo di tempo in millisecondi UTC, fine esclusa. */
export type Interval = { start: number; end: number };

/** Fascia di apertura in minuti dalla mezzanotte, fine esclusa. */
export type OpeningBand = { start: number; end: number };

/** Sette elenchi di fasce, da lunedì (indice 0) a domenica (indice 6). */
export type WeeklyHours = OpeningBand[][];

export const MAX_BANDS_PER_DAY = 4;

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Ordina gli intervalli e fonde quelli che si toccano o si sovrappongono. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/** Le fasce di apertura di un giorno, come istanti UTC. */
export function openingIntervals(dateKey: DateKey, weeklyHours: WeeklyHours): Interval[] {
  const bands = weeklyHours[weekdayOf(dateKey)] ?? [];
  return bands.map((band) => ({
    start: fromShopTime(dateKey, band.start),
    end: fromShopTime(dateKey, band.end),
  }));
}

/** Vero se l'intervallo cade per intero dentro una fascia di apertura di quel giorno. */
export function isWithinOpening(
  interval: Interval,
  dateKey: DateKey,
  weeklyHours: WeeklyHours,
): boolean {
  return openingIntervals(dateKey, weeklyHours).some(
    (open) => interval.start >= open.start && interval.end <= open.end,
  );
}

export type FreeSlotsInput = {
  dateKey: DateKey;
  weeklyHours: WeeklyHours;
  /** Appuntamenti e blocchi che occupano tempo. */
  busy: Interval[];
  durationMinutes: number;
  stepMinutes: number;
  /** Non proporre slot che iniziano prima di questo istante (es. adesso). */
  notBefore?: number;
};

/**
 * Orari di inizio liberi per un servizio di `durationMinutes` in un giorno.
 * Gli slot partono dall'apertura di ogni fascia e avanzano di `stepMinutes`.
 */
export function freeSlotStarts(input: FreeSlotsInput): number[] {
  const { dateKey, weeklyHours, busy, durationMinutes, stepMinutes, notBefore } = input;
  if (durationMinutes <= 0 || stepMinutes <= 0) return [];
  const busyMerged = mergeIntervals(busy);
  const bands = weeklyHours[weekdayOf(dateKey)] ?? [];
  const starts: number[] = [];
  for (const band of bands) {
    for (
      let minutes = band.start;
      minutes + durationMinutes <= band.end;
      minutes += stepMinutes
    ) {
      const start = fromShopTime(dateKey, minutes);
      const candidate = { start, end: fromShopTime(dateKey, minutes + durationMinutes) };
      if (notBefore !== undefined && start < notBefore) continue;
      if (busyMerged.some((interval) => overlaps(candidate, interval))) continue;
      starts.push(start);
    }
  }
  return starts;
}

/** Controlla che l'orario settimanale sia ben formato. Restituisce il primo errore, o `null`. */
export function validateWeeklyHours(weeklyHours: WeeklyHours): string | null {
  if (weeklyHours.length !== 7) {
    return 'Servono gli orari di tutti e sette i giorni.';
  }
  for (const bands of weeklyHours) {
    if (bands.length > MAX_BANDS_PER_DAY) {
      return `Al massimo ${MAX_BANDS_PER_DAY} fasce per giorno.`;
    }
    let previousEnd = -1;
    for (const band of bands) {
      if (
        !Number.isInteger(band.start) ||
        !Number.isInteger(band.end) ||
        band.start < 0 ||
        band.end > DAY_MINUTES
      ) {
        return 'Orario non valido.';
      }
      if (band.end <= band.start) {
        return 'La chiusura deve venire dopo l’apertura.';
      }
      if (band.start < previousEnd) {
        return 'Le fasce dello stesso giorno non possono sovrapporsi.';
      }
      previousEnd = band.end;
    }
  }
  return null;
}
