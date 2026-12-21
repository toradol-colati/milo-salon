import { describe, expect, it } from 'vitest';

import { DEFAULT_WEEKLY_HOURS } from './defaults';
import { formatTime } from './format';
import {
  freeSlotStarts,
  isWithinOpening,
  mergeIntervals,
  openingIntervals,
  overlaps,
  validateWeeklyHours,
} from './slots';
import { fromShopTime } from './time';

const MONDAY = '2026-12-21';
const SUNDAY = '2026-12-27';

function at(dateKey: string, hours: number, minutes = 0): number {
  return fromShopTime(dateKey, hours * 60 + minutes);
}

function interval(dateKey: string, from: [number, number], to: [number, number]) {
  return { start: at(dateKey, ...from), end: at(dateKey, ...to) };
}

describe('overlaps', () => {
  it('due appuntamenti uno dopo l’altro non si sovrappongono', () => {
    const first = interval(MONDAY, [9, 0], [9, 30]);
    const second = interval(MONDAY, [9, 30], [10, 0]);
    expect(overlaps(first, second)).toBe(false);
    expect(overlaps(second, first)).toBe(false);
  });

  it('basta un minuto in comune', () => {
    const first = interval(MONDAY, [9, 0], [9, 31]);
    const second = interval(MONDAY, [9, 30], [10, 0]);
    expect(overlaps(first, second)).toBe(true);
  });

  it('un intervallo dentro l’altro', () => {
    expect(overlaps(interval(MONDAY, [9, 0], [12, 0]), interval(MONDAY, [10, 0], [10, 15]))).toBe(
      true,
    );
  });
});

describe('mergeIntervals', () => {
  it('ordina e fonde gli intervalli che si toccano', () => {
    const merged = mergeIntervals([
      { start: 50, end: 60 },
      { start: 10, end: 20 },
      { start: 20, end: 30 },
      { start: 25, end: 40 },
      { start: 70, end: 70 },
    ]);
    expect(merged).toEqual([
      { start: 10, end: 40 },
      { start: 50, end: 60 },
    ]);
  });

  it('non modifica gli intervalli ricevuti', () => {
    const input = [
      { start: 10, end: 20 },
      { start: 15, end: 30 },
    ];
    mergeIntervals(input);
    expect(input[0]).toEqual({ start: 10, end: 20 });
  });
});

describe('openingIntervals / isWithinOpening', () => {
  it('converte le fasce del giorno in istanti', () => {
    expect(openingIntervals(MONDAY, DEFAULT_WEEKLY_HOURS)).toEqual([
      interval(MONDAY, [9, 0], [13, 0]),
      interval(MONDAY, [15, 0], [19, 30]),
    ]);
    expect(openingIntervals(SUNDAY, DEFAULT_WEEKLY_HOURS)).toEqual([]);
  });

  it('accetta solo intervalli interamente dentro una fascia', () => {
    const within = (from: [number, number], to: [number, number]) =>
      isWithinOpening(interval(MONDAY, from, to), MONDAY, DEFAULT_WEEKLY_HOURS);
    expect(within([9, 0], [9, 30])).toBe(true);
    expect(within([12, 30], [13, 0])).toBe(true);
    expect(within([12, 45], [13, 15])).toBe(false);
    expect(within([8, 45], [9, 15])).toBe(false);
    expect(within([13, 0], [13, 30])).toBe(false);
    // A cavallo della pausa pranzo: tocca due fasce ma non sta in nessuna.
    expect(within([12, 0], [16, 0])).toBe(false);
  });
});

describe('freeSlotStarts', () => {
  const base = {
    dateKey: MONDAY,
    weeklyHours: DEFAULT_WEEKLY_HOURS,
    busy: [],
    durationMinutes: 30,
    stepMinutes: 15,
  };

  it('propone tutti gli orari di una giornata vuota', () => {
    const slots = freeSlotStarts(base).map(formatTime);
    expect(slots[0]).toBe('9:00');
    expect(slots).toContain('12:30');
    expect(slots).not.toContain('12:45');
    expect(slots).toContain('15:00');
    expect(slots.at(-1)).toBe('19:00');
    // Mattina 9:00–12:30 (15 orari), pomeriggio 15:00–19:00 (17 orari).
    expect(slots).toHaveLength(32);
  });

  it('toglie gli orari che toccano un appuntamento o un blocco', () => {
    const slots = freeSlotStarts({
      ...base,
      busy: [interval(MONDAY, [9, 30], [10, 0]), interval(MONDAY, [15, 0], [19, 30])],
    }).map(formatTime);
    expect(slots.slice(0, 3)).toEqual(['9:00', '10:00', '10:15']);
    expect(slots).not.toContain('9:15');
    expect(slots).not.toContain('9:45');
    expect(slots.at(-1)).toBe('12:30');
  });

  it('un servizio lungo deve stare tutto prima della chiusura', () => {
    const slots = freeSlotStarts({ ...base, durationMinutes: 45 }).map(formatTime);
    expect(slots).toContain('12:15');
    expect(slots).not.toContain('12:30');
    expect(slots.at(-1)).toBe('18:45');
  });

  it('non propone orari già passati', () => {
    const slots = freeSlotStarts({ ...base, notBefore: at(MONDAY, 17, 5) }).map(formatTime);
    expect(slots[0]).toBe('17:15');
  });

  it('nessun orario nei giorni di chiusura', () => {
    expect(freeSlotStarts({ ...base, dateKey: SUNDAY })).toEqual([]);
  });

  it('gli orari partono dall’apertura della fascia, non dall’ora piena', () => {
    const weeklyHours = DEFAULT_WEEKLY_HOURS.map(() => [{ start: 9 * 60 + 10, end: 10 * 60 + 10 }]);
    const slots = freeSlotStarts({ ...base, weeklyHours, stepMinutes: 20 }).map(formatTime);
    expect(slots).toEqual(['9:10', '9:30']);
  });

  it('durata o passo non validi non mandano in ciclo', () => {
    expect(freeSlotStarts({ ...base, stepMinutes: 0 })).toEqual([]);
    expect(freeSlotStarts({ ...base, durationMinutes: 0 })).toEqual([]);
  });
});

describe('validateWeeklyHours', () => {
  const closed = [[], [], [], [], [], [], []];

  it('accetta gli orari di partenza e una settimana tutta chiusa', () => {
    expect(validateWeeklyHours(DEFAULT_WEEKLY_HOURS)).toBeNull();
    expect(validateWeeklyHours(closed)).toBeNull();
  });

  it('vuole sette giorni', () => {
    expect(validateWeeklyHours(closed.slice(0, 6))).not.toBeNull();
  });

  it('rifiuta fasce rovesciate, sovrapposte o fuori dalla giornata', () => {
    const withMonday = (bands: { start: number; end: number }[]) => [bands, ...closed.slice(1)];
    expect(validateWeeklyHours(withMonday([{ start: 600, end: 540 }]))).not.toBeNull();
    expect(validateWeeklyHours(withMonday([{ start: 540, end: 540 }]))).not.toBeNull();
    expect(
      validateWeeklyHours(
        withMonday([
          { start: 540, end: 780 },
          { start: 720, end: 900 },
        ]),
      ),
    ).not.toBeNull();
    expect(validateWeeklyHours(withMonday([{ start: -10, end: 60 }]))).not.toBeNull();
    expect(validateWeeklyHours(withMonday([{ start: 600, end: 1500 }]))).not.toBeNull();
    expect(validateWeeklyHours(withMonday([{ start: 540.5, end: 600 }]))).not.toBeNull();
  });

  it('accetta due fasce attaccate e arriva fino a mezzanotte', () => {
    expect(
      validateWeeklyHours([
        [
          { start: 540, end: 780 },
          { start: 780, end: 1440 },
        ],
        ...closed.slice(1),
      ]),
    ).toBeNull();
  });

  it('limita il numero di fasce per giorno', () => {
    const many = [0, 1, 2, 3, 4].map((index) => ({ start: index * 60, end: index * 60 + 30 }));
    expect(validateWeeklyHours([many, ...closed.slice(1)])).not.toBeNull();
  });
});
