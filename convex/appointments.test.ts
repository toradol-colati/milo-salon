import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import {
  at,
  expectAppError,
  MONDAY,
  setupShop,
  SUMMER_MONDAY,
  SUNDAY,
  TUESDAY,
} from './test.setup';

type Shop = Awaited<ReturnType<typeof setupShop>>;

async function dayAgenda(shop: Shop, dateKey: string) {
  return await shop.milo.query(api.agenda.range, { from: at(dateKey, 0), to: at(dateKey, 24) });
}

async function clientCount(shop: Shop) {
  return await shop.t.run(async (ctx) => (await ctx.db.query('clients').collect()).length);
}

function book(shop: Shop, start: number, extra: Record<string, unknown> = {}) {
  return shop.milo.mutation(api.appointments.create, {
    clientId: shop.clients.luca,
    serviceId: shop.services.cut,
    start,
    ...extra,
  });
}

describe('appointments.create', () => {
  it('inserisce l’appuntamento e lo mostra in agenda con cliente e servizio', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9), { notes: '  sfumatura alta  ' });
    const agenda = await dayAgenda(shop, MONDAY);
    expect(agenda.appointments).toEqual([
      {
        _id: id,
        start: at(MONDAY, 9),
        end: at(MONDAY, 9, 30),
        status: 'confirmed',
        clientName: 'Luca Rossi',
        clientNoShowCount: 0,
        serviceName: 'Taglio',
      },
    ]);
    // Nota e telefono arrivano solo aprendo l'appuntamento.
    expect(await shop.milo.query(api.appointments.get, { id })).toEqual({
      _id: id,
      start: at(MONDAY, 9),
      end: at(MONDAY, 9, 30),
      status: 'confirmed',
      notes: 'sfumatura alta',
      source: 'staff',
      serviceId: shop.services.cut,
      client: {
        _id: shop.clients.luca,
        name: 'Luca Rossi',
        phone: '+393330000001',
        noShowCount: 0,
        hasAccount: false,
      },
      service: { _id: shop.services.cut, name: 'Taglio' },
    });
  });

  it('la durata viene dal servizio', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9), { serviceId: shop.services.cutAndBeard });
    const appointment = await shop.milo.query(api.appointments.get, { id });
    expect(appointment?.end).toBe(at(MONDAY, 9, 45));
    expect(appointment?.client.name).toBe('Luca Rossi');
    expect(appointment?.service.name).toBe('Taglio + barba');
  });

  it('rifiuta due appuntamenti che si sovrappongono, anche solo in parte', async () => {
    const shop = await setupShop();
    await book(shop, at(MONDAY, 9, 30));
    const message = await expectAppError(book(shop, at(MONDAY, 9, 30)), 'OVERLAP');
    expect(message).toContain('Luca Rossi');
    expect(message).toContain('9:30 – 10:00');
    await expectAppError(book(shop, at(MONDAY, 9, 15)), 'OVERLAP');
    await expectAppError(book(shop, at(MONDAY, 9, 45)), 'OVERLAP');
    // Un servizio lungo che parte prima e finisce dopo.
    await expectAppError(
      book(shop, at(MONDAY, 9), { serviceId: shop.services.cutAndBeard }),
      'OVERLAP',
    );
    expect((await dayAgenda(shop, MONDAY)).appointments).toHaveLength(1);
  });

  it('la sovrapposizione non si scavalca nemmeno con force', async () => {
    const shop = await setupShop();
    await book(shop, at(MONDAY, 9, 30));
    await expectAppError(book(shop, at(MONDAY, 9, 45), { force: true }), 'OVERLAP');
  });

  it('accetta appuntamenti uno attaccato all’altro', async () => {
    const shop = await setupShop();
    await book(shop, at(MONDAY, 9, 30));
    await book(shop, at(MONDAY, 9));
    await book(shop, at(MONDAY, 10));
    expect((await dayAgenda(shop, MONDAY)).appointments.map((a) => a.start)).toEqual([
      at(MONDAY, 9),
      at(MONDAY, 9, 30),
      at(MONDAY, 10),
    ]);
  });

  it('se due richieste arrivano insieme per lo stesso orario ne passa una sola', async () => {
    const shop = await setupShop();
    const results = await Promise.allSettled([
      book(shop, at(MONDAY, 11)),
      book(shop, at(MONDAY, 11), { clientId: shop.clients.nicolo }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await dayAgenda(shop, MONDAY)).appointments).toHaveLength(1);
  });

  it('fuori orario chiede conferma, e con force passa', async () => {
    const shop = await setupShop();
    // Pausa pranzo, prima dell'apertura, a cavallo della chiusura, domenica.
    await expectAppError(book(shop, at(MONDAY, 13, 30)), 'OUTSIDE_HOURS');
    await expectAppError(book(shop, at(MONDAY, 8, 45)), 'OUTSIDE_HOURS');
    await expectAppError(book(shop, at(MONDAY, 19, 15)), 'OUTSIDE_HOURS');
    await expectAppError(book(shop, at(SUNDAY, 10)), 'OUTSIDE_HOURS');
    await book(shop, at(MONDAY, 13, 30), { force: true });
    await book(shop, at(SUNDAY, 10), { force: true });
    // L'ultimo orario utile prima della chiusura invece va bene.
    await book(shop, at(MONDAY, 19));
  });

  it('rispetta gli orari modificati dalle impostazioni', async () => {
    const shop = await setupShop();
    const weeklyHours = [[{ start: 14 * 60, end: 20 * 60 }], [], [], [], [], [], []];
    await shop.milo.mutation(api.settings.update, { weeklyHours });
    await expectAppError(book(shop, at(MONDAY, 9)), 'OUTSIDE_HOURS');
    await book(shop, at(MONDAY, 14));
    await expectAppError(book(shop, at(TUESDAY, 14)), 'OUTSIDE_HOURS');
  });

  it('gli orari di apertura valgono anche con l’ora legale', async () => {
    const shop = await setupShop();
    await book(shop, at(SUMMER_MONDAY, 9));
    await book(shop, at(SUMMER_MONDAY, 19));
    await expectAppError(book(shop, at(SUMMER_MONDAY, 8)), 'OUTSIDE_HOURS');
    await expectAppError(book(shop, at(SUMMER_MONDAY, 19, 30)), 'OUTSIDE_HOURS');
  });

  it('dentro un blocco chiede conferma, e con force passa', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 10),
      end: at(MONDAY, 11),
      allDay: false,
      reason: 'Dentista',
      cancelAppointments: false,
    });
    const message = await expectAppError(book(shop, at(MONDAY, 10, 30)), 'BLOCKED');
    expect(message).toContain('Dentista');
    await expectAppError(book(shop, at(MONDAY, 9, 45)), 'BLOCKED');
    await book(shop, at(MONDAY, 9, 30));
    await book(shop, at(MONDAY, 11));
    await book(shop, at(MONDAY, 10, 15), { force: true });
  });

  it('un appuntamento disdetto libera il suo orario', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await shop.milo.mutation(api.appointments.setStatus, { id, status: 'cancelled_by_shop' });
    expect((await dayAgenda(shop, MONDAY)).appointments).toEqual([]);
    await book(shop, at(MONDAY, 9), { clientId: shop.clients.nicolo });
  });

  it('crea il cliente al volo, o riusa quello con lo stesso numero', async () => {
    const shop = await setupShop();
    const first = await shop.milo.mutation(api.appointments.create, {
      newClient: { name: '  Marco   Trevisan ', phone: '333 111 2222' },
      serviceId: shop.services.cut,
      start: at(MONDAY, 9),
    });
    const created = await shop.milo.query(api.appointments.get, { id: first });
    expect(created?.client).toMatchObject({
      name: 'Marco Trevisan',
      phone: '+393331112222',
      noShowCount: 0,
    });

    // Stesso numero scritto in un altro modo: è Luca, già in rubrica.
    const second = await shop.milo.mutation(api.appointments.create, {
      newClient: { name: 'Luca', phone: '+39 3330000001' },
      serviceId: shop.services.cut,
      start: at(MONDAY, 10),
    });
    const reused = await shop.milo.query(api.appointments.get, { id: second });
    expect(reused?.client._id).toBe(shop.clients.luca);
    expect(reused?.client.name).toBe('Luca Rossi');

    // Senza telefono si crea sempre una scheda nuova.
    await shop.milo.mutation(api.appointments.create, {
      newClient: { name: 'Nicolò Sartori' },
      serviceId: shop.services.cut,
      start: at(MONDAY, 11),
    });
    expect(await clientCount(shop)).toBe(4);
  });

  it('se l’orario non è libero non resta nessun cliente creato a metà', async () => {
    const shop = await setupShop();
    await book(shop, at(MONDAY, 9));
    await expectAppError(
      shop.milo.mutation(api.appointments.create, {
        newClient: { name: 'Fantasma' },
        serviceId: shop.services.cut,
        start: at(MONDAY, 9),
      }),
      'OVERLAP',
    );
    expect(await clientCount(shop)).toBe(2);
  });

  it('rifiuta richieste incomplete o senza senso', async () => {
    const shop = await setupShop();
    const base = { serviceId: shop.services.cut, start: at(MONDAY, 9) };
    await expectAppError(shop.milo.mutation(api.appointments.create, base), 'INVALID');
    await expectAppError(
      shop.milo.mutation(api.appointments.create, {
        ...base,
        clientId: shop.clients.luca,
        newClient: { name: 'Due clienti' },
      }),
      'INVALID',
    );
    await expectAppError(book(shop, at(MONDAY, 9) + 1234), 'INVALID');
    await expectAppError(book(shop, 12), 'INVALID');
    await expectAppError(book(shop, at(MONDAY, 9), { notes: 'x'.repeat(501) }), 'INVALID');
    await expectAppError(
      shop.milo.mutation(api.appointments.create, { ...base, newClient: { name: '   ' } }),
      'INVALID',
    );
    await expectAppError(
      shop.milo.mutation(api.appointments.create, {
        ...base,
        newClient: { name: 'Mario', phone: '12' },
      }),
      'INVALID',
    );
    await expectAppError(book(shop, at(MONDAY, 9), { serviceId: shop.services.retired }), 'NOT_FOUND');
    expect((await dayAgenda(shop, MONDAY)).appointments).toEqual([]);
  });
});

describe('appointments.reschedule', () => {
  it('sposta l’appuntamento mantenendo la durata', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9), { serviceId: shop.services.cutAndBeard });
    await shop.milo.mutation(api.appointments.reschedule, { id, start: at(TUESDAY, 16) });
    expect((await dayAgenda(shop, MONDAY)).appointments).toEqual([]);
    expect((await dayAgenda(shop, TUESDAY)).appointments).toMatchObject([
      { _id: id, start: at(TUESDAY, 16), end: at(TUESDAY, 16, 45) },
    ]);
  });

  it('può spostarsi di poco, sopra il suo stesso orario', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await shop.milo.mutation(api.appointments.reschedule, { id, start: at(MONDAY, 9, 15) });
    expect((await shop.milo.query(api.appointments.get, { id }))?.start).toBe(at(MONDAY, 9, 15));
  });

  it('non può finire sopra un altro appuntamento, né fuori orario senza conferma', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await book(shop, at(MONDAY, 10), { clientId: shop.clients.nicolo });
    await expectAppError(
      shop.milo.mutation(api.appointments.reschedule, { id, start: at(MONDAY, 9, 45) }),
      'OVERLAP',
    );
    await expectAppError(
      shop.milo.mutation(api.appointments.reschedule, { id, start: at(MONDAY, 13) }),
      'OUTSIDE_HOURS',
    );
    await shop.milo.mutation(api.appointments.reschedule, { id, start: at(MONDAY, 13), force: true });
    expect((await shop.milo.query(api.appointments.get, { id }))?.start).toBe(at(MONDAY, 13));
  });

  it('si spostano solo gli appuntamenti confermati', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await shop.milo.mutation(api.appointments.setStatus, { id, status: 'completed' });
    await expectAppError(
      shop.milo.mutation(api.appointments.reschedule, { id, start: at(MONDAY, 10) }),
      'INVALID',
    );
  });
});

describe('appointments.update', () => {
  it('cambia servizio e ricalcola la fine', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await shop.milo.mutation(api.appointments.update, { id, serviceId: shop.services.cutAndBeard });
    expect(await shop.milo.query(api.appointments.get, { id })).toMatchObject({
      serviceId: shop.services.cutAndBeard,
      end: at(MONDAY, 9, 45),
    });
  });

  it('un servizio più lungo non può invadere l’appuntamento dopo', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await book(shop, at(MONDAY, 9, 30), { clientId: shop.clients.nicolo });
    await expectAppError(
      shop.milo.mutation(api.appointments.update, { id, serviceId: shop.services.cutAndBeard }),
      'OVERLAP',
    );
    expect((await shop.milo.query(api.appointments.get, { id }))?.end).toBe(at(MONDAY, 9, 30));
  });

  it('scrive e cancella la nota', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await shop.milo.mutation(api.appointments.update, { id, notes: 'Porta il figlio' });
    expect((await shop.milo.query(api.appointments.get, { id }))?.notes).toBe('Porta il figlio');
    await shop.milo.mutation(api.appointments.update, { id, notes: '  ' });
    expect((await shop.milo.query(api.appointments.get, { id }))?.notes).toBeUndefined();
  });
});

describe('appointments.setStatus', () => {
  async function noShowCount(shop: Shop) {
    const record = await shop.milo.query(api.clients.get, { id: shop.clients.luca });
    return record?.client.noShowCount;
  }

  it('tiene il conto di chi non si presenta, anche se Milo si corregge', async () => {
    const shop = await setupShop();
    const first = await book(shop, at(MONDAY, 9));
    const second = await book(shop, at(MONDAY, 10));
    await shop.milo.mutation(api.appointments.setStatus, { id: first, status: 'no_show' });
    expect(await noShowCount(shop)).toBe(1);
    // Segnare due volte lo stesso appuntamento non conta doppio.
    await shop.milo.mutation(api.appointments.setStatus, { id: first, status: 'no_show' });
    expect(await noShowCount(shop)).toBe(1);
    await shop.milo.mutation(api.appointments.setStatus, { id: second, status: 'no_show' });
    expect(await noShowCount(shop)).toBe(2);
    await shop.milo.mutation(api.appointments.setStatus, { id: first, status: 'completed' });
    expect(await noShowCount(shop)).toBe(1);
    await shop.milo.mutation(api.appointments.setStatus, { id: second, status: 'confirmed' });
    expect(await noShowCount(shop)).toBe(0);
    expect((await dayAgenda(shop, MONDAY)).appointments.map((a) => a.clientNoShowCount)).toEqual([
      0, 0,
    ]);
  });

  it('chi non si è presentato resta visibile in agenda, chi ha disdetto no', async () => {
    const shop = await setupShop();
    const first = await book(shop, at(MONDAY, 9));
    const second = await book(shop, at(MONDAY, 10));
    await shop.milo.mutation(api.appointments.setStatus, { id: first, status: 'no_show' });
    await shop.milo.mutation(api.appointments.setStatus, { id: second, status: 'cancelled_by_shop' });
    expect((await dayAgenda(shop, MONDAY)).appointments).toMatchObject([
      { _id: first, status: 'no_show' },
    ]);
  });

  it('un appuntamento disdetto torna in agenda solo se l’orario è ancora libero', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    await shop.milo.mutation(api.appointments.setStatus, { id, status: 'cancelled_by_shop' });
    const other = await book(shop, at(MONDAY, 9, 15), { clientId: shop.clients.nicolo });
    await expectAppError(
      shop.milo.mutation(api.appointments.setStatus, { id, status: 'confirmed' }),
      'OVERLAP',
    );
    await shop.milo.mutation(api.appointments.setStatus, { id: other, status: 'cancelled_by_shop' });
    await shop.milo.mutation(api.appointments.setStatus, { id, status: 'confirmed' });
    expect((await dayAgenda(shop, MONDAY)).appointments).toMatchObject([{ _id: id }]);
  });
});

describe('agenda.range', () => {
  it('include gli appuntamenti a cavallo dei confini e rifiuta intervalli assurdi', async () => {
    const shop = await setupShop();
    const id = await book(shop, at(MONDAY, 9));
    const touching = await shop.milo.query(api.agenda.range, {
      from: at(MONDAY, 9, 15),
      to: at(MONDAY, 9, 20),
    });
    expect(touching.appointments).toMatchObject([{ _id: id }]);
    const after = await shop.milo.query(api.agenda.range, {
      from: at(MONDAY, 9, 30),
      to: at(MONDAY, 10),
    });
    expect(after.appointments).toEqual([]);
    await expectAppError(
      shop.milo.query(api.agenda.range, { from: at(MONDAY, 9), to: at(MONDAY, 9) }),
      'INVALID',
    );
    await expectAppError(
      shop.milo.query(api.agenda.range, { from: at(MONDAY, 9), to: at(MONDAY, 9) + 90 * 86_400_000 }),
      'INVALID',
    );
  });
});
