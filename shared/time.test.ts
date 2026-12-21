import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  dateKeyOf,
  dayBounds,
  daysInMonth,
  diffDays,
  firstOfMonth,
  fromShopTime,
  isValidDateKey,
  MINUTE_MS,
  shopOffsetMinutes,
  startOfWeek,
  toShopTime,
  weekdayOf,
} from './time';

const HOUR_MS = 60 * MINUTE_MS;

/** L'ora di Roma secondo il database dei fusi orari di Node: è il riferimento. */
const rome = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function romeTime(utcMs: number) {
  const parts = Object.fromEntries(
    rome.formatToParts(new Date(utcMs)).map((part) => [part.type, part.value]),
  );
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: WEEKDAY_INDEX[parts.weekday],
  };
}

describe('toShopTime', () => {
  it('coincide con Europe/Rome ogni mezz’ora dal 2024 al 2036', () => {
    const from = Date.UTC(2024, 0, 1);
    const to = Date.UTC(2036, 0, 1);
    const mismatches: string[] = [];
    for (let instant = from; instant < to; instant += 30 * MINUTE_MS) {
      const expected = romeTime(instant);
      const actual = toShopTime(instant);
      if (
        actual.dateKey !== expected.dateKey ||
        actual.minutes !== expected.minutes ||
        actual.weekday !== expected.weekday
      ) {
        mismatches.push(new Date(instant).toISOString());
        if (mismatches.length > 5) break;
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('scompone la data', () => {
    // 21 dicembre 2026, 09:30 a Roma (ora solare, UTC+1): è un lunedì.
    expect(toShopTime(Date.UTC(2026, 11, 21, 8, 30))).toEqual({
      dateKey: '2026-12-21',
      year: 2026,
      month: 12,
      day: 21,
      weekday: 0,
      minutes: 9 * 60 + 30,
    });
  });
});

describe('shopOffsetMinutes', () => {
  it('cambia alle 01:00 UTC dell’ultima domenica di marzo e di ottobre', () => {
    const spring = Date.UTC(2026, 2, 29, 1);
    expect(shopOffsetMinutes(spring - 1)).toBe(60);
    expect(shopOffsetMinutes(spring)).toBe(120);
    const autumn = Date.UTC(2026, 9, 25, 1);
    expect(shopOffsetMinutes(autumn - 1)).toBe(120);
    expect(shopOffsetMinutes(autumn)).toBe(60);
  });
});

describe('fromShopTime', () => {
  it('è l’inverso di toShopTime, ora per ora, per dodici anni', () => {
    const from = Date.UTC(2024, 0, 1);
    const to = Date.UTC(2036, 0, 1);
    const mismatches: string[] = [];
    for (let instant = from; instant < to; instant += HOUR_MS) {
      const shopTime = toShopTime(instant);
      const back = fromShopTime(shopTime.dateKey, shopTime.minutes);
      // Nella notte di ottobre l'ora tra le 2 e le 3 esiste due volte: si sceglie la prima.
      const isSecondOccurrence = shopOffsetMinutes(instant) === 60 && shopOffsetMinutes(instant - HOUR_MS) === 120;
      const expected = isSecondOccurrence ? instant - HOUR_MS : instant;
      if (back !== expected) {
        mismatches.push(new Date(instant).toISOString());
        if (mismatches.length > 5) break;
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('converte un orario normale, d’inverno e d’estate', () => {
    expect(fromShopTime('2026-12-21', 9 * 60)).toBe(Date.UTC(2026, 11, 21, 8));
    expect(fromShopTime('2026-07-01', 9 * 60)).toBe(Date.UTC(2026, 6, 1, 7));
  });

  it('salta all’ora dopo se l’orario non esiste (notte di marzo)', () => {
    // Il 29 marzo 2026 dalle 2:00 si passa direttamente alle 3:00.
    expect(fromShopTime('2026-03-29', 2 * 60)).toBe(Date.UTC(2026, 2, 29, 1));
    expect(toShopTime(fromShopTime('2026-03-29', 2 * 60 + 30)).minutes).toBe(3 * 60 + 30);
  });

  it('sceglie la prima occorrenza se l’orario esiste due volte (notte di ottobre)', () => {
    expect(fromShopTime('2026-10-25', 2 * 60 + 30)).toBe(Date.UTC(2026, 9, 25, 0, 30));
  });

  it('accetta 1440 come mezzanotte di fine giornata', () => {
    expect(fromShopTime('2026-12-21', 1440)).toBe(fromShopTime('2026-12-22', 0));
  });

  it('rifiuta una data scritta male', () => {
    expect(() => fromShopTime('21/12/2026', 0)).toThrow();
  });
});

describe('dayBounds', () => {
  it('dà giornate di 24 ore, tranne nei due giorni del cambio dell’ora', () => {
    const length = (dateKey: string) => {
      const { start, end } = dayBounds(dateKey);
      return (end - start) / HOUR_MS;
    };
    expect(length('2026-12-21')).toBe(24);
    expect(length('2026-03-29')).toBe(23);
    expect(length('2026-10-25')).toBe(25);
  });

  it('contiene tutti e soli gli istanti di quel giorno', () => {
    const { start, end } = dayBounds('2026-12-21');
    expect(dateKeyOf(start)).toBe('2026-12-21');
    expect(dateKeyOf(end - 1)).toBe('2026-12-21');
    expect(dateKeyOf(start - 1)).toBe('2026-12-20');
    expect(dateKeyOf(end)).toBe('2026-12-22');
  });
});

describe('calendario', () => {
  it('addDays attraversa mesi, anni e anni bisestili', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
  });

  it('diffDays conta i giorni di calendario anche a cavallo del cambio dell’ora', () => {
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    expect(diffDays('2026-12-21', '2026-12-14')).toBe(-7);
    expect(diffDays('2026-12-21', '2026-12-21')).toBe(0);
  });

  it('weekdayOf parte da lunedì', () => {
    expect(weekdayOf('2026-12-21')).toBe(0);
    expect(weekdayOf('2026-12-27')).toBe(6);
  });

  it('startOfWeek torna al lunedì', () => {
    expect(startOfWeek('2026-12-21')).toBe('2026-12-21');
    expect(startOfWeek('2026-12-27')).toBe('2026-12-21');
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28');
  });

  it('mesi', () => {
    expect(firstOfMonth('2026-12-21')).toBe('2026-12-01');
    expect(addMonths('2026-12-21', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01');
    expect(daysInMonth('2028-02-10')).toBe(29);
    expect(daysInMonth('2026-02-10')).toBe(28);
    expect(daysInMonth('2026-12-01')).toBe(31);
  });

  it('isValidDateKey riconosce le date impossibili', () => {
    expect(isValidDateKey('2026-12-21')).toBe(true);
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-1-1')).toBe(false);
    expect(isValidDateKey('oggi')).toBe(false);
  });
});
