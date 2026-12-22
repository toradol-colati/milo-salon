import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRASH_DAYS } from '../shared/defaults';
import { api, internal } from './_generated/api';
import { at, expectAppError, FIRST_PAGE, MONDAY, setupShop, TUESDAY } from './test.setup';

type Shop = Awaited<ReturnType<typeof setupShop>>;

const DAY_MS = 24 * 60 * 60 * 1000;

function book(shop: Shop, client: 'luca' | 'nicolo', start: number, notes?: string) {
  return shop.milo.mutation(api.appointments.create, {
    clientId: shop.clients[client],
    serviceId: shop.services.cut,
    start,
    notes,
  });
}

async function trashLuca(shop: Shop) {
  return (await shop.milo.mutation(api.clients.remove, { id: shop.clients.luca }))!;
}

describe('cestino', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Venerdì 18 dicembre 2026, 10:00 a Roma: MONDAY e TUESDAY sono nel futuro.
    vi.setSystemTime(at('2026-12-18', 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('riprendere una scheda la riporta com’era, con storico, note e assenze', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.clients.update, {
      id: shop.clients.luca,
      name: 'Luca Rossi',
      phone: '333 000 0001',
      email: 'luca@example.com',
      notes: 'Allergico al lattice',
    });
    const missed = await book(shop, 'luca', at('2026-12-14', 9), 'sfumatura alta');
    await shop.milo.mutation(api.appointments.setStatus, { id: missed, status: 'no_show' });
    await book(shop, 'luca', at(MONDAY, 9));

    const trashId = await trashLuca(shop);
    const { clientId, cancelled } = await shop.milo.mutation(api.trash.restore, { id: trashId });

    expect(cancelled).toBe(0);
    expect(clientId).not.toBe(shop.clients.luca);
    const record = await shop.milo.query(api.clients.get, { id: clientId });
    expect(record?.client).toMatchObject({
      name: 'Luca Rossi',
      phone: '+393330000001',
      email: 'luca@example.com',
      notes: 'Allergico al lattice',
      noShowCount: 1,
    });
    expect(record?.history.map(({ start, status }) => ({ start, status }))).toEqual([
      { start: at(MONDAY, 9), status: 'confirmed' },
      { start: at('2026-12-14', 9), status: 'no_show' },
    ]);
    // La scheda si ritrova cercandola, l'appuntamento è di nuovo in agenda e l'orario è occupato.
    const found = await shop.milo.query(api.clients.list, { search: '0001', paginationOpts: FIRST_PAGE });
    expect(found.page.map((client) => client._id)).toEqual([clientId]);
    await expectAppError(book(shop, 'nicolo', at(MONDAY, 9)), 'OVERLAP');
    expect(await shop.milo.query(api.trash.list, {})).toEqual([]);
    // Riprenderla due volte non si può.
    await expectAppError(shop.milo.mutation(api.trash.restore, { id: trashId }), 'NOT_FOUND');
  });

  it('se l’orario nel frattempo è stato dato a un altro, l’appuntamento torna come disdetto', async () => {
    const shop = await setupShop();
    await book(shop, 'luca', at(MONDAY, 9));
    await book(shop, 'luca', at(TUESDAY, 9));
    const trashId = await trashLuca(shop);
    const other = await book(shop, 'nicolo', at(MONDAY, 9, 15));

    const { clientId, cancelled } = await shop.milo.mutation(api.trash.restore, { id: trashId });
    expect(cancelled).toBe(1);
    const record = await shop.milo.query(api.clients.get, { id: clientId });
    expect(record?.history.map(({ start, status }) => ({ start, status }))).toEqual([
      { start: at(TUESDAY, 9), status: 'confirmed' },
      { start: at(MONDAY, 9), status: 'cancelled_by_shop' },
    ]);
    // L'appuntamento preso nel frattempo resta com'è.
    expect((await shop.milo.query(api.appointments.get, { id: other }))?.status).toBe('confirmed');
  });

  it('non riprende una scheda se il suo numero adesso è di un altro cliente', async () => {
    const shop = await setupShop();
    const trashId = await trashLuca(shop);
    await shop.milo.mutation(api.clients.create, { name: 'Luca Bianchi', phone: '333 000 0001' });
    const message = await expectAppError(
      shop.milo.mutation(api.trash.restore, { id: trashId }),
      'INVALID',
    );
    expect(message).toContain('Luca Bianchi');
    expect(await shop.milo.query(api.trash.list, {})).toHaveLength(1);
  });

  it('cancellare per sempre toglie la scheda dal cestino senza riportarla in rubrica', async () => {
    const shop = await setupShop();
    await book(shop, 'luca', at(MONDAY, 9));
    const trashId = await trashLuca(shop);
    await shop.milo.mutation(api.trash.erase, { id: trashId });
    await shop.milo.mutation(api.trash.erase, { id: trashId });

    const left = await shop.t.run(async (ctx) => ({
      trash: await ctx.db.query('trash').collect(),
      clients: await ctx.db.query('clients').collect(),
      appointments: await ctx.db.query('appointments').collect(),
    }));
    expect(left.trash).toEqual([]);
    expect(left.clients.map((client) => client.name)).toEqual(['Nicolò Sartori']);
    expect(left.appointments).toEqual([]);
  });

  it('dopo la scadenza il cestino si svuota da solo, e solo delle schede scadute', async () => {
    const shop = await setupShop();
    await trashLuca(shop);
    vi.setSystemTime(Date.now() + (TRASH_DAYS - 1) * DAY_MS);
    await shop.milo.mutation(api.clients.remove, { id: shop.clients.nicolo });

    await shop.t.mutation(internal.trash.purgeExpired, {});
    expect(await shop.milo.query(api.trash.list, {})).toHaveLength(2);

    vi.setSystemTime(Date.now() + 2 * DAY_MS);
    await shop.t.mutation(internal.trash.purgeExpired, {});
    expect(await shop.milo.query(api.trash.list, {})).toMatchObject([{ name: 'Nicolò Sartori' }]);
  });

  it('l’elenco dice quando scade ogni scheda', async () => {
    const shop = await setupShop();
    const trashId = await trashLuca(shop);
    const [item] = await shop.milo.query(api.trash.list, {});
    expect(item).toMatchObject({
      _id: trashId,
      name: 'Luca Rossi',
      phone: '+393330000001',
      appointments: 0,
    });
    expect(Math.abs(item.deletedAt - Date.now())).toBeLessThan(1000);
    expect(item.expiresAt - item.deletedAt).toBe(TRASH_DAYS * DAY_MS);
  });
});
