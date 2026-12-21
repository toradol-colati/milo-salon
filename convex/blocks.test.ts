import { describe, expect, it } from 'vitest';

import { addDays } from '../shared/time';
import { api } from './_generated/api';
import { at, expectAppError, MONDAY, setupShop, TUESDAY } from './test.setup';

type Shop = Awaited<ReturnType<typeof setupShop>>;

function book(shop: Shop, start: number, client: 'luca' | 'nicolo' = 'luca') {
  return shop.milo.mutation(api.appointments.create, {
    clientId: shop.clients[client],
    serviceId: shop.services.cut,
    start,
  });
}

describe('blocks', () => {
  it('un blocco compare in agenda e nell’elenco dei prossimi', async () => {
    const shop = await setupShop();
    const { blockId, cancelled } = await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 12),
      end: at(MONDAY, 13),
      allDay: false,
      reason: '  Commercialista ',
      cancelAppointments: false,
    });
    expect(cancelled).toBe(0);
    const agenda = await shop.milo.query(api.agenda.range, { from: at(MONDAY, 0), to: at(MONDAY, 24) });
    expect(agenda.blocks).toMatchObject([
      { _id: blockId, start: at(MONDAY, 12), end: at(MONDAY, 13), allDay: false, reason: 'Commercialista' },
    ]);
    expect(await shop.milo.query(api.blocks.list, { from: at(MONDAY, 12, 59) })).toHaveLength(1);
    // Un blocco già finito non è più tra i prossimi.
    expect(await shop.milo.query(api.blocks.list, { from: at(MONDAY, 13) })).toEqual([]);
    // E non tocca il giorno dopo.
    const nextDay = await shop.milo.query(api.agenda.range, { from: at(TUESDAY, 0), to: at(TUESDAY, 24) });
    expect(nextDay.blocks).toEqual([]);
  });

  it('le ferie di più giorni coprono ogni giorno del periodo', async () => {
    const shop = await setupShop();
    const lastDay = addDays(MONDAY, 13);
    await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 0),
      end: at(lastDay, 24),
      allDay: true,
      reason: 'Ferie',
      cancelAppointments: false,
    });
    for (const dateKey of [MONDAY, addDays(MONDAY, 6), lastDay]) {
      const agenda = await shop.milo.query(api.agenda.range, { from: at(dateKey, 0), to: at(dateKey, 24) });
      expect(agenda.blocks).toHaveLength(1);
      // Vale anche per la domenica in mezzo: il blocco si segnala prima dell'orario di chiusura.
      await expectAppError(book(shop, at(dateKey, 10)), 'BLOCKED');
    }
    const after = addDays(lastDay, 1);
    expect(
      (await shop.milo.query(api.agenda.range, { from: at(after, 0), to: at(after, 24) })).blocks,
    ).toEqual([]);
    await book(shop, at(after, 10));
  });

  it('elenca gli appuntamenti coperti e, se richiesto, li disdice', async () => {
    const shop = await setupShop();
    const before = await book(shop, at(MONDAY, 9));
    const inside = await book(shop, at(MONDAY, 10), 'nicolo');
    const straddling = await book(shop, at(MONDAY, 10, 45));
    const done = await book(shop, at(MONDAY, 11, 30), 'nicolo');
    await shop.milo.mutation(api.appointments.setStatus, { id: done, status: 'completed' });
    const range = { start: at(MONDAY, 9, 30), end: at(MONDAY, 12) };

    const affected = await shop.milo.query(api.blocks.affected, range);
    expect(affected.map((appointment) => appointment._id)).toEqual([inside, straddling]);
    expect(affected[0]).toMatchObject({ clientName: 'Nicolò Sartori', serviceName: 'Taglio' });

    const { cancelled } = await shop.milo.mutation(api.blocks.create, {
      ...range,
      allDay: false,
      cancelAppointments: true,
    });
    expect(cancelled).toBe(2);
    const status = async (id: typeof before) =>
      (await shop.milo.query(api.appointments.get, { id }))?.status;
    expect(await status(before)).toBe('confirmed');
    expect(await status(inside)).toBe('cancelled_by_shop');
    expect(await status(straddling)).toBe('cancelled_by_shop');
    // Un appuntamento già fatto resta com'è.
    expect(await status(done)).toBe('completed');
    expect(await shop.milo.query(api.blocks.affected, range)).toEqual([]);
  });

  it('senza conferma gli appuntamenti coperti restano dove sono', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 10));
    const { cancelled } = await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 9),
      end: at(MONDAY, 13),
      allDay: false,
      cancelAppointments: false,
    });
    expect(cancelled).toBe(0);
    expect((await shop.milo.query(api.appointments.get, { id }))?.status).toBe('confirmed');
  });

  it('tolto il blocco, l’orario torna prenotabile', async () => {
    const shop = await setupShop();
    const { blockId } = await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 9),
      end: at(MONDAY, 13),
      allDay: false,
      cancelAppointments: false,
    });
    await expectAppError(book(shop, at(MONDAY, 10)), 'BLOCKED');
    await shop.milo.mutation(api.blocks.remove, { id: blockId });
    await book(shop, at(MONDAY, 10));
    // Togliere due volte lo stesso blocco non dà errore.
    await shop.milo.mutation(api.blocks.remove, { id: blockId });
  });

  it('rifiuta blocchi rovesciati, vuoti, troppo lunghi o con orari non validi', async () => {
    const shop = await setupShop();
    const create = (start: number, end: number, reason?: string) =>
      shop.milo.mutation(api.blocks.create, {
        start,
        end,
        allDay: false,
        reason,
        cancelAppointments: false,
      });
    await expectAppError(create(at(MONDAY, 12), at(MONDAY, 11)), 'INVALID');
    await expectAppError(create(at(MONDAY, 12), at(MONDAY, 12)), 'INVALID');
    await expectAppError(create(at(MONDAY, 12), at(addDays(MONDAY, 400), 12)), 'INVALID');
    await expectAppError(create(at(MONDAY, 12) + 5, at(MONDAY, 13)), 'INVALID');
    await expectAppError(create(at(MONDAY, 12), at(MONDAY, 13), 'x'.repeat(81)), 'INVALID');
    expect(await shop.milo.query(api.blocks.list, { from: 0 })).toEqual([]);
  });
});
