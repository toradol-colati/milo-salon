import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, internal } from './_generated/api';
import { at, MONDAY, openCustomer, setupOpenShop, TUESDAY } from './test.setup';

const ANNA = { name: 'Anna Verdi', email: 'anna@example.com', phone: '333 000 0009' };
const WEDNESDAY = '2026-12-23';

type Mail = { to: string[]; subject: string; text: string; html: string };
let mails: Mail[] = [];
let answers: number[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at(MONDAY, 8));
  mails = [];
  answers = [];
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const status = answers.shift() ?? 200;
    if (status === 200) mails.push(JSON.parse(init.body) as Mail);
    return new Response('{}', { status });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup() {
  const shop = await setupOpenShop();
  const anna = await openCustomer(shop.t, ANNA);
  const book = (start: number) =>
    anna.caller.mutation(api.booking.create, { serviceId: shop.services.cut, start });
  /** Fa passare il tempo quanto basta perché partano le email in coda. */
  const settle = async () => {
    await shop.t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(61_000));
    return mails.splice(0).map((mail) => mail.subject);
  };
  return { ...shop, anna, book, settle };
}

describe('email degli appuntamenti', () => {
  it('conferma, spostamento e disdetta arrivano una volta sola', async () => {
    const { anna, book, settle } = await setup();
    const id = await book(at(TUESDAY, 10));
    await anna.caller.mutation(api.booking.move, { id, start: at(TUESDAY, 11) });
    // Prenotato e spostato prima che partisse l'email: ne arriva una, con l'orario giusto.
    expect(await settle()).toEqual(['Appuntamento confermato: Martedì 22 dicembre alle 11:00']);
    await anna.caller.mutation(api.booking.move, { id, start: at(TUESDAY, 12) });
    expect(await settle()).toEqual(['Appuntamento spostato: Martedì 22 dicembre alle 12:00']);
    await anna.caller.mutation(api.booking.cancel, { id });
    expect(await settle()).toEqual(['Hai disdetto l’appuntamento: Martedì 22 dicembre alle 12:00']);
  });

  it('se Milo annulla subito una modifica non parte nulla', async () => {
    const { milo, book, settle } = await setup();
    const id = await book(at(TUESDAY, 10));
    await settle();
    await milo.mutation(api.appointments.setStatus, { id, status: 'cancelled_by_shop' });
    await milo.mutation(api.appointments.setStatus, { id, status: 'confirmed' });
    await milo.mutation(api.appointments.reschedule, { id, start: at(TUESDAY, 11) });
    await milo.mutation(api.appointments.reschedule, { id, start: at(TUESDAY, 10) });
    expect(await settle()).toEqual([]);
    await milo.mutation(api.appointments.setStatus, { id, status: 'cancelled_by_shop' });
    expect(await settle()).toEqual([
      'Appuntamento disdetto dal negozio: Martedì 22 dicembre alle 10:00',
    ]);
  });

  it('una chiusura avvisa i clienti disdetti, chi non ha un account no', async () => {
    const { t, milo, clients, services, book, settle } = await setup();
    await book(at(TUESDAY, 10));
    await milo.mutation(api.appointments.create, {
      clientId: clients.luca,
      serviceId: services.cut,
      start: at(TUESDAY, 11),
    });
    await settle();
    await milo.mutation(api.blocks.create, {
      start: at(TUESDAY, 0),
      end: at(TUESDAY, 24),
      allDay: true,
      reason: 'Motivo privato',
      cancelAppointments: true,
    });
    await t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(61_000));
    expect(mails.map((mail) => mail.to)).toEqual([[ANNA.email]]);
    expect(mails[0].text).not.toContain('Motivo privato');
  });

  it('riprova se il servizio è giù, si arrende se la richiesta è sbagliata', async () => {
    const { t } = await setup();
    answers = [500, 429];
    const sending = t.action(internal.emails.sendCode, { to: ANNA.email, code: '123456' });
    await vi.advanceTimersByTimeAsync(20_000);
    await sending;
    expect(mails).toHaveLength(1);
    answers = [422];
    await expect(
      t.action(internal.emails.sendCode, { to: ANNA.email, code: '123456' }),
    ).rejects.toThrow('Email non spedita: risposta 422.');
  });

  it('un nome scritto dal negozio non diventa codice nell’email', async () => {
    const { t, milo } = await setup();
    await milo.mutation(api.settings.update, { shopName: '<img src=x onerror=alert(1)>' });
    await t.action(internal.emails.sendCode, { to: ANNA.email, code: '123456' });
    expect(mails[0].html).toContain('&lt;img src=x');
    expect(mails[0].html).not.toContain('<img');
  });
});

describe('promemoria', () => {
  it('parte una volta, il giorno prima, e segue gli spostamenti', async () => {
    const { t, book, milo, settle } = await setup();
    const id = await book(at(WEDNESDAY, 10));
    await settle();
    const remind = async () => {
      await t.mutation(internal.emails.remind, {});
      return await settle();
    };
    vi.setSystemTime(at(TUESDAY, 9));
    expect(await remind()).toEqual([]);
    await milo.mutation(api.appointments.reschedule, { id, start: at(WEDNESDAY, 12) });
    await settle();
    vi.setSystemTime(at(TUESDAY, 10, 5));
    expect(await remind()).toEqual([]);
    vi.setSystemTime(at(TUESDAY, 12, 5));
    expect(await remind()).toEqual(['Promemoria dell’appuntamento: Mercoledì 23 dicembre alle 12:00']);
    expect(await remind()).toEqual([]);
  });

  it('non parte per chi ha appena prenotato, per chi non lo vuole, né per chi ha disdetto', async () => {
    const { t, anna, book, milo, settle } = await setup();
    await book(at(MONDAY, 18));
    const wednesday = await book(at(WEDNESDAY, 10));
    await settle();
    const remind = async () => {
      await t.mutation(internal.emails.remind, {});
      return await settle();
    };
    expect(await remind()).toEqual([]);
    await anna.caller.mutation(api.customer.updateProfile, { remindersOff: true });
    vi.setSystemTime(at(TUESDAY, 11));
    expect(await remind()).toEqual([]);
    await anna.caller.mutation(api.customer.updateProfile, { remindersOff: false });
    await milo.mutation(api.settings.update, { reminderHours: 0 });
    expect(await remind()).toEqual([]);
    await milo.mutation(api.settings.update, { reminderHours: 24 });
    await anna.caller.mutation(api.booking.cancel, { id: wednesday });
    await settle();
    expect(await remind()).toEqual([]);
  });
});
