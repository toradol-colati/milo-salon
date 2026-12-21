import { describe, expect, it } from 'vitest';

import { agendaWindow, clipToDay, closedRanges } from './agenda';
import { DEFAULT_WEEKLY_HOURS } from './defaults';
import { fromShopTime } from './time';

const MONDAY = '2026-12-21';
const at = (dateKey: string, hours: number, minutes = 0) => fromShopTime(dateKey, hours * 60 + minutes);

describe('clipToDay', () => {
  it('dà i minuti di un appuntamento dentro la giornata', () => {
    expect(clipToDay({ start: at(MONDAY, 9), end: at(MONDAY, 9, 30) }, MONDAY)).toEqual({
      start: 540,
      end: 570,
    });
  });

  it('ignora quello che cade in un altro giorno', () => {
    expect(clipToDay({ start: at(MONDAY, 9), end: at(MONDAY, 10) }, '2026-12-22')).toBeNull();
    // Finisce esattamente a mezzanotte: non tocca il giorno dopo.
    expect(clipToDay({ start: at(MONDAY, 23), end: at(MONDAY, 24) }, '2026-12-22')).toBeNull();
  });

  it('taglia un blocco di più giorni ai confini della giornata', () => {
    const holiday = { start: at('2026-12-20', 0), end: at('2026-12-27', 24) };
    expect(clipToDay(holiday, MONDAY)).toEqual({ start: 0, end: 1440 });
    const fromNoon = { start: at(MONDAY, 12), end: at('2026-12-23', 12) };
    expect(clipToDay(fromNoon, MONDAY)).toEqual({ start: 720, end: 1440 });
    expect(clipToDay(fromNoon, '2026-12-23')).toEqual({ start: 0, end: 720 });
  });

  it('non dà mai una durata negativa, nemmeno quando l’ora torna indietro', () => {
    // 25 ottobre 2026: le 2:30 esistono due volte. Dalle 2:30 (prima) alle 2:15 (seconda) passano 45 minuti.
    const start = Date.UTC(2026, 9, 25, 0, 30);
    const end = Date.UTC(2026, 9, 25, 1, 15);
    const clipped = clipToDay({ start, end }, '2026-10-25');
    expect(clipped).toEqual({ start: 150, end: 195 });
  });
});

describe('agendaWindow', () => {
  it('copre gli orari di apertura con un’ora di margine', () => {
    expect(agendaWindow(DEFAULT_WEEKLY_HOURS, [])).toEqual({ start: 8 * 60, end: 21 * 60 });
  });

  it('si allarga per un appuntamento fuori orario', () => {
    expect(agendaWindow(DEFAULT_WEEKLY_HOURS, [{ start: 7 * 60 + 30, end: 8 * 60 }])).toEqual({
      start: 6 * 60,
      end: 21 * 60,
    });
    expect(agendaWindow(DEFAULT_WEEKLY_HOURS, [{ start: 21 * 60, end: 21 * 60 + 45 }])).toEqual({
      start: 8 * 60,
      end: 23 * 60,
    });
  });

  it('resta dentro la giornata', () => {
    const always = DEFAULT_WEEKLY_HOURS.map(() => [{ start: 0, end: 1440 }]);
    expect(agendaWindow(always, [])).toEqual({ start: 0, end: 1440 });
  });

  it('senza orari né appuntamenti mostra una giornata tipo', () => {
    expect(agendaWindow([[], [], [], [], [], [], []], [])).toEqual({ start: 480, end: 1200 });
  });
});

describe('closedRanges', () => {
  const window = { start: 8 * 60, end: 21 * 60 };

  it('trova i buchi prima, tra e dopo le fasce', () => {
    expect(closedRanges(DEFAULT_WEEKLY_HOURS[0], window)).toEqual([
      { start: 480, end: 540 },
      { start: 780, end: 900 },
      { start: 1170, end: 1260 },
    ]);
  });

  it('un giorno di chiusura è chiuso per tutta la finestra', () => {
    expect(closedRanges([], window)).toEqual([window]);
  });

  it('una fascia che copre tutta la finestra non lascia buchi', () => {
    expect(closedRanges([{ start: 0, end: 1440 }], window)).toEqual([]);
  });
});
