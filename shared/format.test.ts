import { describe, expect, it } from 'vitest';

import {
  formatDateFull,
  formatDateLong,
  formatDateShort,
  formatDateSpan,
  formatDateTime,
  formatDayMonth,
  formatDuration,
  formatMinutes,
  formatMonthYear,
  formatPrice,
  formatTime,
  formatTimeRange,
  formatWeekRange,
  parsePrice,
  priceToInput,
} from './format';

describe('date e orari', () => {
  it('orari', () => {
    expect(formatMinutes(0)).toBe('0:00');
    expect(formatMinutes(9 * 60 + 5)).toBe('9:05');
    expect(formatMinutes(19 * 60 + 30)).toBe('19:30');
    expect(formatTime(Date.UTC(2026, 11, 21, 8, 30))).toBe('9:30');
    expect(formatTimeRange(Date.UTC(2026, 11, 21, 8), Date.UTC(2026, 11, 21, 8, 30))).toBe(
      '9:00 – 9:30',
    );
  });

  it('date', () => {
    expect(formatDateLong('2026-12-21')).toBe('Lunedì 21 dicembre');
    expect(formatDateShort('2026-12-27')).toBe('dom 27 dic');
    expect(formatDateFull('2027-01-06')).toBe('6 gennaio 2027');
    expect(formatMonthYear('2026-12-21')).toBe('Dicembre 2026');
    expect(formatDateTime(Date.UTC(2026, 6, 1, 7, 15))).toBe('mer 1 lug, 9:15');
    expect(formatDateTime(Date.UTC(2026, 6, 1, 7, 15), 2026)).toBe('mer 1 lug, 9:15');
    expect(formatDateTime(Date.UTC(2025, 11, 15, 8, 30), 2026)).toBe('lun 15 dic 2025, 9:30');
  });

  it('periodi', () => {
    expect(formatDayMonth('2026-12-21')).toBe('21 dicembre');
    expect(formatWeekRange('2026-12-21')).toBe('21 – 27 dicembre');
    expect(formatWeekRange('2026-12-28')).toBe('28 dic – 3 gen');
    expect(formatDateSpan('2026-12-24', '2026-12-24')).toBe('24 dicembre');
    expect(formatDateSpan('2026-12-24', '2026-12-27')).toBe('24 – 27 dicembre');
    expect(formatDateSpan('2026-12-28', '2027-01-03')).toBe('28 dic – 3 gen');
    expect(formatDateSpan('2026-08-10', '2026-08-23')).toBe('10 – 23 agosto');
  });

  it('durate', () => {
    expect(formatDuration(20)).toBe('20 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(90)).toBe('1 h 30 min');
  });
});

describe('prezzi', () => {
  it('formatPrice', () => {
    expect(formatPrice(1800)).toBe('€ 18');
    expect(formatPrice(1850)).toBe('€ 18,50');
    expect(formatPrice(1805)).toBe('€ 18,05');
    expect(formatPrice(0)).toBe('€ 0');
    expect(formatPrice(undefined)).toBe('prezzo da definire');
  });

  it('parsePrice accetta virgola, punto e il simbolo dell’euro', () => {
    expect(parsePrice('18')).toBe(1800);
    expect(parsePrice('18,5')).toBe(1850);
    expect(parsePrice('18.50')).toBe(1850);
    expect(parsePrice(' € 22 ')).toBe(2200);
    expect(parsePrice('19,99')).toBe(1999);
    expect(parsePrice('')).toBeUndefined();
    expect(parsePrice('   ')).toBeUndefined();
  });

  it('parsePrice rifiuta quello che non è un prezzo', () => {
    expect(parsePrice('diciotto')).toBeNull();
    expect(parsePrice('-5')).toBeNull();
    expect(parsePrice('18,555')).toBeNull();
    expect(parsePrice('1.000,00')).toBeNull();
  });

  it('priceToInput e parsePrice sono coerenti', () => {
    for (const cents of [0, 5, 1800, 1850, 1999, 100000]) {
      expect(parsePrice(priceToInput(cents))).toBe(cents);
    }
    expect(priceToInput(undefined)).toBe('');
  });
});
