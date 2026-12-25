import { describe, expect, it } from 'vitest';

import { canStillChange, earliestStart, lastBookableDay, missingForBooking, overNoShowLimit } from './booking';
import { privacyNotice } from './privacy';
import { fromShopTime } from './time';

const RULES = { minAdvanceMinutes: 60, cancellationNoticeMinutes: 180, bookingHorizonDays: 30 };
const at = (dateKey: string, hours: number) => fromShopTime(dateKey, hours * 60);

describe('regole della prenotazione', () => {
  it('anticipo minimo e ultimo giorno', () => {
    const now = at('2026-12-21', 9);
    expect(earliestStart(now, RULES)).toBe(at('2026-12-21', 10));
    expect(lastBookableDay(now, RULES)).toBe('2027-01-20');
  });

  it('si cambia fino al preavviso compreso, mai dopo l’inizio', () => {
    const start = at('2026-12-21', 12);
    expect(canStillChange(start, at('2026-12-21', 9), RULES)).toBe(true);
    expect(canStillChange(start, at('2026-12-21', 9) + 1, RULES)).toBe(false);
    expect(canStillChange(start, start, { ...RULES, cancellationNoticeMinutes: 0 })).toBe(false);
  });

  it('il limite di assenze a zero, o mai scelto, non ferma nessuno', () => {
    expect(overNoShowLimit(9, undefined)).toBe(false);
    expect(overNoShowLimit(9, 0)).toBe(false);
    expect(overNoShowLimit(1, 2)).toBe(false);
    expect(overNoShowLimit(2, 2)).toBe(true);
  });

  it('dice cosa manca per aprire', () => {
    const ready = {
      address: 'Via Roma 1',
      phone: '+390422123456',
      legalName: 'Milo',
      privacyEmail: 'a@b.it',
      retentionMonths: 24,
      emailReady: true,
    };
    expect(missingForBooking(ready)).toEqual([]);
    expect(missingForBooking({ ...ready, legalName: '', emailReady: false })).toEqual([
      'titolare dei dati',
      'servizio di invio delle email',
    ]);
  });
});

describe('informativa', () => {
  it('contiene i dati del titolare e la durata scelta, e segnala ciò che manca', () => {
    const base = { shopName: 'Milo Salon', address: 'Via Roma 1', phone: '' };
    const full = JSON.stringify(
      privacyNotice({ ...base, legalName: 'Milo Bianchi', privacyEmail: 'a@b.it', retentionMonths: 24 }),
    );
    expect(full).toContain('Milo Bianchi, Via Roma 1');
    expect(full).toContain('dopo 2 anni dall’ultimo appuntamento');
    expect(full).not.toContain('da completare');
    expect(JSON.stringify(privacyNotice(base))).toContain('[da completare]');
  });
});
