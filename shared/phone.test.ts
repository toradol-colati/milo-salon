import { describe, expect, it } from 'vitest';

import { formatPhone, isValidPhone, normalizePhone } from './phone';

describe('normalizePhone', () => {
  it('porta ogni scrittura dello stesso numero alla stessa forma', () => {
    const expected = '+393331234567';
    for (const input of [
      '3331234567',
      '333 123 4567',
      '333-123.4567',
      '+39 333 1234567',
      '0039 333 123 4567',
      ' (333) 1234567 ',
    ]) {
      expect(normalizePhone(input)).toBe(expected);
    }
  });

  it('lascia stare i prefissi esteri', () => {
    expect(normalizePhone('+41 79 123 45 67')).toBe('+41791234567');
    expect(normalizePhone('0041791234567')).toBe('+41791234567');
  });

  it('restituisce stringa vuota se il numero manca', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone('   ')).toBe('');
    expect(normalizePhone('n.d.')).toBe('');
    expect(normalizePhone('+')).toBe('');
  });
});

describe('isValidPhone', () => {
  it('controlla la lunghezza', () => {
    expect(isValidPhone('+393331234567')).toBe(true);
    expect(isValidPhone('+390421123456')).toBe(true);
    expect(isValidPhone('+39333')).toBe(false);
    expect(isValidPhone('3331234567')).toBe(false);
    expect(isValidPhone('')).toBe(false);
    expect(isValidPhone('+3933312345678901234')).toBe(false);
  });
});

describe('formatPhone', () => {
  it('mostra i cellulari italiani a gruppi', () => {
    expect(formatPhone('+393331234567')).toBe('333 123 4567');
  });

  it('non tocca fissi e numeri esteri', () => {
    expect(formatPhone('+390421123456')).toBe('0421123456');
    expect(formatPhone('+41791234567')).toBe('+41791234567');
  });
});
