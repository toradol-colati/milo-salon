/**
 * Numeri di telefono. Si salvano in formato internazionale (`+39…`) così lo
 * stesso cliente si ritrova anche se il numero viene scritto in modi diversi.
 */

const DEFAULT_PREFIX = '+39';

/** "333 123 4567" → "+393331234567". Stringa vuota se il numero manca. */
export function normalizePhone(input: string): string {
  let value = input.trim().replace(/[^\d+]/g, '');
  if (value === '') return '';
  if (value.startsWith('00')) {
    value = `+${value.slice(2)}`;
  }
  const hasPrefix = value.startsWith('+');
  const digits = value.replace(/\+/g, '');
  if (digits === '') return '';
  return hasPrefix ? `+${digits}` : `${DEFAULT_PREFIX}${digits}`;
}

/** Vero per un numero già normalizzato e di lunghezza plausibile. */
export function isValidPhone(normalized: string): boolean {
  return /^\+\d{8,15}$/.test(normalized);
}

/** "+393331234567" → "333 123 4567". I numeri esteri restano in formato internazionale. */
export function formatPhone(normalized: string): string {
  if (!normalized.startsWith(DEFAULT_PREFIX)) return normalized;
  const national = normalized.slice(DEFAULT_PREFIX.length);
  if (national.startsWith('3') && national.length >= 9) {
    return `${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
  }
  return national;
}
