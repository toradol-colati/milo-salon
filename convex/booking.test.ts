import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addDays } from '../shared/time';
import { api } from './_generated/api';
import { at, expectAppError, MONDAY, openCustomer, setupOpenShop, SUNDAY, TUESDAY } from './test.setup';

const ANNA = { name: 'Anna Verdi', email: 'anna@example.com', phone: '333 000 0009' };
const BRUNO = { name: 'Bruno Neri', email: 'bruno@example.com', phone: '333 000 0010' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at(MONDAY, 8));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup() {
  const shop = await setupOpenShop();
  const anna = await openCustomer(shop.t, ANNA);
  const bruno = await openCustomer(shop.t, BRUNO);
  const book = (who: typeof anna, start: number, serviceId = shop.services.cut) =>
    who.caller.mutation(api.booking.create, { serviceId, start });
  const freeOn = async (dateKey: string, serviceId = shop.services.cut) =>
    (await shop.t.query(api.booking.slots, { serviceId, from: dateKey, days: 1 }))[0].starts;
  return { ...shop, shop, anna, bruno, book, freeOn };
}

describe('vetrina', () => {
  it('mostra servizi attivi e contatti anche a chi non ha un account', async () => {
    const { t } = await setup();
    const shop = await t.query(api.booking.shop, {});
    expect(shop).toMatchObject({ open: true, address: 'Via Roma 1, Treviso', phone: '+390422123456' });
    expect(shop.services.map((service) => service.name)).toEqual(['Taglio', 'Taglio + barba']);
  });

  it('gli orari liberi tolgono appuntamenti e blocchi, senza dire di chi sono', async () => {
    const { t, milo, anna, book, services } = await setup();
    await book(anna, at(MONDAY, 10));
    await milo.mutation(api.blocks.create, {
      start: at(MONDAY, 15),
      end: at(MONDAY, 19, 30),
      allDay: false,
      reason: 'Visita medica',
      cancelAppointments: false,
    });
    const days = await t.query(api.booking.slots, { serviceId: services.cut, from: MONDAY, days: 7 });
    expect(days.map((day) => day.dateKey)).toEqual(
      Array.from({ length: 7 }, (_, index) => addDays(MONDAY, index)),
    );
    const [monday] = days;
    expect(monday.starts).toContain(at(MONDAY, 9, 30));
    expect(monday.starts).toContain(at(MONDAY, 10, 30));
    for (const minutes of [45, 60, 75]) {
      expect(monday.starts).not.toContain(at(MONDAY, 9, minutes));
    }
    expect(monday.starts.every((start) => start < at(MONDAY, 13))).toBe(true);
    expect(days.at(-1)).toEqual({ dateKey: SUNDAY, starts: [] });
    // Solo giorni e istanti: niente nomi, motivi o servizi degli altri.
    expect(Object.keys(monday).sort()).toEqual(['dateKey', 'starts']);
    expect(JSON.stringify(days)).not.toMatch(/Anna|Visita|Taglio/);
  });

  it('con le prenotazioni chiuse non mostra orari e non lascia prenotare', async () => {
    const { t, milo, anna, book, services } = await setup();
    const id = await book(anna, at(MONDAY, 15));
    await milo.mutation(api.settings.update, { bookingEnabled: false });
    expect(await t.query(api.booking.slots, { serviceId: services.cut, from: MONDAY, days: 7 })).toEqual([]);
    await expectAppError(book(anna, at(MONDAY, 16)), 'CALL_SHOP');
    await expectAppError(
      anna.caller.mutation(api.booking.move, { id, start: at(MONDAY, 16) }),
      'CALL_SHOP',
    );
    // Disdire libera un orario: si può sempre.
    await anna.caller.mutation(api.booking.cancel, { id });
  });

  it('rifiuta intervalli troppo lunghi o senza senso', async () => {
    const { t, services } = await setup();
    const ask = (from: string, days: number) =>
      t.query(api.booking.slots, { serviceId: services.cut, from, days });
    await expectAppError(ask(MONDAY, 15), 'INVALID');
    await expectAppError(ask(MONDAY, 0), 'INVALID');
    await expectAppError(ask('2026-02-31', 7), 'INVALID');
  });
});

describe('booking.create', () => {
  it('prenota, e Milo lo vede in agenda come preso dall’app', async () => {
    const { milo, anna, book, freeOn } = await setup();
    const id = await book(anna, at(MONDAY, 10));
    expect(await milo.query(api.appointments.get, { id })).toMatchObject({
      start: at(MONDAY, 10),
      end: at(MONDAY, 10, 30),
      status: 'confirmed',
      source: 'app',
      client: { name: 'Anna Verdi', hasAccount: true },
    });
    expect(await freeOn(MONDAY)).not.toContain(at(MONDAY, 10));
  });

  it('di due clienti sullo stesso orario ne passa uno, e l’altro non sa di chi è', async () => {
    const { anna, bruno, book } = await setup();
    const results = await Promise.allSettled([
      book(anna, at(MONDAY, 10)),
      book(bruno, at(MONDAY, 10)),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    const message = await expectAppError(book(bruno, at(MONDAY, 10)), 'OVERLAP');
    expect(message).not.toContain('Anna');
  });

  it('accetta solo gli orari che propone: passo, chiusura, pausa, blocchi', async () => {
    const { milo, anna, book } = await setup();
    await milo.mutation(api.blocks.create, {
      start: at(TUESDAY, 9),
      end: at(TUESDAY, 10),
      allDay: false,
      reason: 'Dentista',
      cancelAppointments: false,
    });
    for (const start of [
      at(MONDAY, 10, 7), // fuori dal passo di 15 minuti
      at(MONDAY, 12, 45), // finirebbe a negozio chiuso
      at(MONDAY, 14),
      at(SUNDAY, 10),
    ]) {
      await expectAppError(book(anna, start), 'OVERLAP');
    }
    expect(await expectAppError(book(anna, at(TUESDAY, 9)), 'OVERLAP')).not.toContain('Dentista');
    await expectAppError(book(anna, at(MONDAY, 10) + 1), 'INVALID');
  });

  it('rispetta anticipo minimo e giorni prenotabili', async () => {
    const { anna, book, milo } = await setup();
    vi.setSystemTime(at(MONDAY, 9, 1));
    // Serve un'ora di anticipo: alle 9:01 le 10:00 sono già troppo vicine.
    await expectAppError(book(anna, at(MONDAY, 10)), 'INVALID');
    await book(anna, at(MONDAY, 10, 15));
    await milo.mutation(api.settings.update, { bookingHorizonDays: 1 });
    await expectAppError(book(anna, at(addDays(MONDAY, 2), 10)), 'INVALID');
    await book(anna, at(TUESDAY, 10));
  });

  it('non supera il massimo di appuntamenti, e un doppio tocco non ne crea due', async () => {
    const { anna, book, t } = await setup();
    const first = await book(anna, at(MONDAY, 15));
    expect(await book(anna, at(MONDAY, 15))).toBe(first);
    await book(anna, at(MONDAY, 16));
    await expectAppError(book(anna, at(MONDAY, 17)), 'INVALID');
    // Disdirne uno ne libera uno.
    await anna.caller.mutation(api.booking.cancel, { id: first });
    await book(anna, at(MONDAY, 17));
    expect(await t.run(async (ctx) => (await ctx.db.query('appointments').collect()).length)).toBe(3);
  });

  it('un servizio tolto non si prenota', async () => {
    const { anna, book, services } = await setup();
    await expectAppError(book(anna, at(MONDAY, 10), services.retired), 'NOT_FOUND');
  });

  it('chi ha troppe assenze, o è stato sospeso, deve chiamare', async () => {
    const { milo, anna, bruno, book, t } = await setup();
    await milo.mutation(api.settings.update, { noShowLimit: 2 });
    await t.run(async (ctx) => await ctx.db.patch('clients', anna.clientId, { noShowCount: 1 }));
    await book(anna, at(MONDAY, 10));
    await t.run(async (ctx) => await ctx.db.patch('clients', anna.clientId, { noShowCount: 2 }));
    await expectAppError(book(anna, at(MONDAY, 11)), 'CALL_SHOP');
    expect(await anna.caller.query(api.customer.profile, {})).toMatchObject({ mustCall: true });

    await milo.mutation(api.clients.setBookingBlocked, { id: bruno.clientId, blocked: true });
    await expectAppError(book(bruno, at(MONDAY, 11)), 'CALL_SHOP');
    await milo.mutation(api.clients.setBookingBlocked, { id: bruno.clientId, blocked: false });
    await book(bruno, at(MONDAY, 11));
  });

  it('dopo troppe operazioni in un giorno si ferma', async () => {
    const { anna, book } = await setup();
    for (let index = 0; index < 10; index++) {
      const id = await book(anna, at(MONDAY, 15));
      await anna.caller.mutation(api.booking.cancel, { id });
    }
    await expectAppError(book(anna, at(MONDAY, 15)), 'TOO_MANY');
    vi.setSystemTime(at(TUESDAY, 8, 30));
    await book(anna, at(TUESDAY, 10));
  });
});

describe('spostare e disdire', () => {
  it('sposta tenendo la durata, e l’orario di prima torna libero', async () => {
    const { anna, book, milo, freeOn, services } = await setup();
    const id = await book(anna, at(TUESDAY, 10), services.cutAndBeard);
    // Milo cambia la durata del servizio: chi ha già prenotato tiene la sua.
    await milo.mutation(api.services.update, { id: services.cutAndBeard, durationMinutes: 60 });
    const [day] = await anna.caller.query(api.booking.slotsForMove, { id, from: TUESDAY, days: 1 });
    // Il suo stesso orario conta come libero: può anticipare di un quarto d'ora.
    expect(day.starts).toContain(at(TUESDAY, 9, 45));
    await anna.caller.mutation(api.booking.move, { id, start: at(TUESDAY, 9, 45) });
    expect(await anna.caller.query(api.booking.get, { id })).toMatchObject({
      start: at(TUESDAY, 9, 45),
      end: at(TUESDAY, 10, 30),
    });
    expect(await freeOn(TUESDAY)).toContain(at(TUESDAY, 10, 30));
  });

  it('dopo il preavviso si deve chiamare', async () => {
    const { anna, book } = await setup();
    const id = await book(anna, at(MONDAY, 12));
    vi.setSystemTime(at(MONDAY, 9));
    await anna.caller.mutation(api.booking.move, { id, start: at(MONDAY, 12, 15) });
    vi.setSystemTime(at(MONDAY, 9, 16));
    await expectAppError(anna.caller.mutation(api.booking.cancel, { id }), 'CALL_SHOP');
    await expectAppError(
      anna.caller.mutation(api.booking.move, { id, start: at(MONDAY, 15) }),
      'CALL_SHOP',
    );
  });

  it('l’appuntamento di un altro è come se non esistesse', async () => {
    const { anna, bruno, book, milo, clients, services } = await setup();
    const annas = await book(anna, at(MONDAY, 12));
    const lucas = await milo.mutation(api.appointments.create, {
      clientId: clients.luca,
      serviceId: services.cut,
      start: at(MONDAY, 16),
    });
    for (const id of [annas, lucas]) {
      expect(await bruno.caller.query(api.booking.get, { id })).toBeNull();
      expect(
        await bruno.caller.query(api.booking.slotsForMove, { id, from: MONDAY, days: 1 }),
      ).toEqual([]);
      await expectAppError(
        bruno.caller.mutation(api.booking.move, { id, start: at(MONDAY, 17) }),
        'NOT_FOUND',
      );
      await expectAppError(bruno.caller.mutation(api.booking.cancel, { id }), 'NOT_FOUND');
    }
    expect(await bruno.caller.query(api.customer.appointments, { now: at(MONDAY, 0) })).toEqual({
      upcoming: [],
      past: [],
    });
  });

  it('nel registro chi ha agito è «Cliente»', async () => {
    const { anna, book, milo } = await setup();
    const id = await book(anna, at(MONDAY, 12));
    await anna.caller.mutation(api.booking.cancel, { id });
    const { page } = await milo.query(api.audit.list, {
      paginationOpts: { numItems: 2, cursor: null },
    });
    expect(page.map(({ actor, text }) => [actor, text])).toEqual([
      ['Cliente', 'Appuntamento disdetto dal cliente: Anna Verdi, lun 21 dic, 12:00'],
      ['Cliente', 'Nuovo appuntamento: Anna Verdi, lun 21 dic, 12:00, Taglio'],
    ]);
  });
});
