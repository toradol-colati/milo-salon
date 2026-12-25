import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, DEFAULT_WEEKLY_HOURS } from '../shared/defaults';
import { api } from './_generated/api';
import { expectAppError, setupShop } from './test.setup';

describe('settings', () => {
  it('prima di ogni modifica valgono i valori di partenza', async () => {
    const shop = await setupShop();
    expect(await shop.milo.query(api.settings.get, {})).toEqual({
      ...DEFAULT_SETTINGS,
      emailReady: false,
    });
  });

  it('modifica solo i campi inviati e li ripulisce', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.settings.update, {
      shopName: '  Milo Barber Shop ',
      address: ' Via Roma 1, Treviso ',
      phone: '0422 123456',
    });
    await shop.milo.mutation(api.settings.update, { slotStepMinutes: 30 });
    expect(await shop.milo.query(api.settings.get, {})).toEqual({
      ...DEFAULT_SETTINGS,
      shopName: 'Milo Barber Shop',
      address: 'Via Roma 1, Treviso',
      phone: '+390422123456',
      slotStepMinutes: 30,
      emailReady: false,
    });
    // Resta un solo documento di impostazioni.
    const saved = await shop.t.run(async (ctx) => await ctx.db.query('settings').collect());
    expect(saved).toHaveLength(1);
  });

  it('salva gli orari della settimana', async () => {
    const shop = await setupShop();
    const weeklyHours = DEFAULT_WEEKLY_HOURS.map((bands, index) =>
      index === 0 ? [] : [{ start: 8 * 60 + 30, end: 18 * 60 }],
    );
    await shop.milo.mutation(api.settings.update, { weeklyHours });
    expect((await shop.milo.query(api.settings.get, {})).weeklyHours).toEqual(weeklyHours);
  });

  it('rifiuta valori non validi senza cambiare nulla', async () => {
    const shop = await setupShop();
    const update = (changes: Parameters<typeof shop.milo.mutation<typeof api.settings.update>>[1]) =>
      shop.milo.mutation(api.settings.update, changes);
    await expectAppError(update({ shopName: '   ' }), 'INVALID');
    await expectAppError(update({ shopName: 'x'.repeat(61) }), 'INVALID');
    await expectAppError(update({ address: 'x'.repeat(201) }), 'INVALID');
    await expectAppError(update({ phone: '12' }), 'INVALID');
    await expectAppError(update({ slotStepMinutes: 7 }), 'INVALID');
    await expectAppError(update({ minAdvanceMinutes: -1 }), 'INVALID');
    await expectAppError(update({ cancellationNoticeMinutes: 1.5 }), 'INVALID');
    await expectAppError(update({ bookingHorizonDays: 0 }), 'INVALID');
    await expectAppError(update({ maxFutureBookingsPerClient: 21 }), 'INVALID');
    await expectAppError(update({ weeklyHours: [[]] }), 'INVALID');
    await expectAppError(update({ noShowLimit: 21 }), 'INVALID');
    await expectAppError(update({ reminderHours: 73 }), 'INVALID');
    await expectAppError(update({ vatNumber: '123' }), 'INVALID');
    await expectAppError(update({ privacyEmail: 'milo' }), 'INVALID');
    await expectAppError(update({ retentionMonths: 5 }), 'INVALID');
    await expectAppError(
      update({ weeklyHours: DEFAULT_WEEKLY_HOURS.map(() => [{ start: 600, end: 540 }]) }),
      'INVALID',
    );
    // Un campo valido insieme a uno sbagliato: non si salva nemmeno quello valido.
    await expectAppError(update({ shopName: 'Nuovo nome', slotStepMinutes: 7 }), 'INVALID');
    expect(await shop.milo.query(api.settings.get, {})).toEqual({
      ...DEFAULT_SETTINGS,
      emailReady: false,
    });
  });

  it('il telefono del negozio si può togliere', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.settings.update, { phone: '0422 123456' });
    await shop.milo.mutation(api.settings.update, { phone: '' });
    expect((await shop.milo.query(api.settings.get, {})).phone).toBe('');
  });
});

describe('services', () => {
  it('elenca i servizi attivi in ordine, e tutti se richiesto', async () => {
    const shop = await setupShop();
    const active = await shop.milo.query(api.services.list, {});
    expect(active.map((service) => service.name)).toEqual(['Taglio', 'Taglio + barba']);
    const all = await shop.milo.query(api.services.list, { includeInactive: true });
    expect(all.map((service) => service.name)).toEqual(['Taglio', 'Taglio + barba', 'Colore']);
  });

  it('un servizio nuovo va in fondo, con o senza prezzo', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.services.create, { name: ' Barba ', durationMinutes: 20 });
    await shop.milo.mutation(api.services.create, {
      name: 'Shampoo',
      durationMinutes: 10,
      priceCents: 500,
    });
    const all = await shop.milo.query(api.services.list, { includeInactive: true });
    expect(all.map((service) => [service.name, service.priceCents, service.active])).toEqual([
      ['Taglio', undefined, true],
      ['Taglio + barba', undefined, true],
      ['Colore', undefined, false],
      ['Barba', undefined, true],
      ['Shampoo', 500, true],
    ]);
  });

  it('modifica nome, durata e prezzo, toglie il prezzo, disattiva e riattiva', async () => {
    const shop = await setupShop();
    const id = shop.services.cut;
    const read = async () =>
      (await shop.milo.query(api.services.list, { includeInactive: true })).find(
        (service) => service._id === id,
      );
    await shop.milo.mutation(api.services.update, {
      id,
      name: 'Taglio classico',
      durationMinutes: 35,
      priceCents: 1800,
    });
    expect(await read()).toMatchObject({ name: 'Taglio classico', durationMinutes: 35, priceCents: 1800 });
    await shop.milo.mutation(api.services.update, { id, priceCents: null });
    expect((await read())?.priceCents).toBeUndefined();
    await shop.milo.mutation(api.services.update, { id, active: false });
    expect((await shop.milo.query(api.services.list, {})).map((s) => s.name)).toEqual(['Taglio + barba']);
    await shop.milo.mutation(api.services.update, { id, active: true });
    expect(await shop.milo.query(api.services.list, {})).toHaveLength(2);
  });

  it('cambiare la durata non tocca gli appuntamenti già presi', async () => {
    const shop = await setupShop();
    const start = Date.UTC(2026, 11, 21, 8);
    const appointment = await shop.milo.mutation(api.appointments.create, {
      clientId: shop.clients.luca,
      serviceId: shop.services.cut,
      start,
    });
    await shop.milo.mutation(api.services.update, { id: shop.services.cut, durationMinutes: 60 });
    const saved = await shop.milo.query(api.appointments.get, { id: appointment });
    expect(saved?.end).toBe(start + 30 * 60_000);
  });

  it('rifiuta nomi, durate e prezzi non validi', async () => {
    const shop = await setupShop();
    const create = (name: string, durationMinutes: number, priceCents?: number) =>
      shop.milo.mutation(api.services.create, { name, durationMinutes, priceCents });
    await expectAppError(create('  ', 30), 'INVALID');
    await expectAppError(create('x'.repeat(41), 30), 'INVALID');
    await expectAppError(create('Lampo', 0), 'INVALID');
    await expectAppError(create('Strano', 32), 'INVALID');
    await expectAppError(create('Infinito', 485), 'INVALID');
    await expectAppError(create('Negativo', 30, -100), 'INVALID');
    await expectAppError(create('Decimale', 30, 10.5), 'INVALID');
    await expectAppError(
      shop.milo.mutation(api.services.update, { id: shop.services.cut, durationMinutes: 7 }),
      'INVALID',
    );
    // Una modifica rifiutata a metà non lascia tracce: il nome valido non viene salvato.
    await expectAppError(
      shop.milo.mutation(api.services.update, {
        id: shop.services.cut,
        name: 'Nome nuovo',
        durationMinutes: 7,
      }),
      'INVALID',
    );
    expect((await shop.milo.query(api.services.list, {})).map((s) => s.name)).toEqual([
      'Taglio',
      'Taglio + barba',
    ]);
  });
});
