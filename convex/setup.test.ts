import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SERVICES, DEFAULT_SETTINGS } from '../shared/defaults';
import { isWithinOpening, overlaps } from '../shared/slots';
import { dateKeyOf, weekdayOf } from '../shared/time';
import { api, internal } from './_generated/api';
import schema from './schema';
import { at, FIRST_PAGE, modules } from './test.setup';

describe('setup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Mercoledì 23 dicembre 2026, 11:00 a Roma.
    vi.setSystemTime(at('2026-12-23', 11));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('seed crea impostazioni e servizi una volta sola', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.setup.seed, {});
    await t.mutation(internal.setup.seed, {});
    const data = await t.run(async (ctx) => ({
      settings: await ctx.db.query('settings').collect(),
      services: await ctx.db.query('services').collect(),
    }));
    expect(data.settings).toHaveLength(1);
    expect(data.settings[0]).toMatchObject(DEFAULT_SETTINGS);
    expect(data.services.map((service) => service.name)).toEqual(
      DEFAULT_SERVICES.map((service) => service.name),
    );
  });

  it('grantStaff abilita un account, senza doppioni', async () => {
    const t = convexTest(schema, modules);
    const milo = t.withIdentity({ subject: 'user-1' });
    expect(await milo.query(api.me.get, {})).toMatchObject({ isStaff: false });
    await t.mutation(internal.setup.grantStaff, { userId: 'user-1', name: 'Milo' });
    await t.mutation(internal.setup.grantStaff, { userId: 'user-1', name: 'Milo' });
    expect(await milo.query(api.me.get, {})).toMatchObject({ isStaff: true, name: 'Milo' });
    expect(await t.run(async (ctx) => await ctx.db.query('staff').collect())).toHaveLength(1);
    // Un altro account resta fuori.
    expect(await t.withIdentity({ subject: 'user-2' }).query(api.me.get, {})).toMatchObject({
      isStaff: false,
    });
  });

  it('seedDemo riempie due settimane senza sovrapposizioni e dentro l’orario', async () => {
    const t = convexTest(schema, modules);
    const message = await t.mutation(internal.setup.seedDemo, {});
    expect(message).toMatch(/^Creati 10 clienti e \d+ appuntamenti di esempio\.$/);

    const { appointments, clients } = await t.run(async (ctx) => ({
      appointments: await ctx.db.query('appointments').collect(),
      clients: await ctx.db.query('clients').collect(),
    }));
    expect(clients).toHaveLength(10);
    expect(appointments.length).toBeGreaterThan(60);

    const sorted = [...appointments].sort((a, b) => a.start - b.start);
    for (let index = 1; index < sorted.length; index++) {
      expect(overlaps(sorted[index - 1], sorted[index])).toBe(false);
    }
    const now = Date.now();
    for (const appointment of appointments) {
      const dateKey = dateKeyOf(appointment.start);
      expect(weekdayOf(dateKey)).not.toBe(6);
      expect(isWithinOpening(appointment, dateKey, DEFAULT_SETTINGS.weeklyHours)).toBe(true);
      expect(appointment.status).toBe(appointment.end < now ? 'completed' : 'confirmed');
    }
    // Copre la settimana in corso e la successiva: da lunedì 21 dicembre a sabato 2 gennaio.
    expect(dateKeyOf(sorted[0].start)).toBe('2026-12-21');
    expect(dateKeyOf(sorted.at(-1)!.start)).toBe('2027-01-02');
  });

  it('seedDemo si rifiuta di mescolarsi a dati veri', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('clients', {
        name: 'Cliente vero',
        phone: '',
        noShowCount: 0,
        searchText: 'cliente vero',
      });
    });
    await expect(t.mutation(internal.setup.seedDemo, {})).rejects.toThrow(/già dei clienti/);
    expect(await t.run(async (ctx) => await ctx.db.query('appointments').collect())).toEqual([]);
  });

  it('reindexClients rende trovabili le schede salvate col vecchio testo di ricerca', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.setup.grantStaff, { userId: 'user-1', name: 'Milo' });
    const milo = t.withIdentity({ subject: 'user-1' });
    await t.run(async (ctx) => {
      // Come veniva salvata una scheda prima che si potesse cercare dalle ultime cifre.
      await ctx.db.insert('clients', {
        name: 'Luca Rossi',
        phone: '+393330000001',
        noShowCount: 0,
        searchText: 'luca rossi 393330000001 3330000001',
      });
    });
    const search = async (text: string) =>
      (await milo.query(api.clients.list, { search: text, paginationOpts: FIRST_PAGE })).page.map(
        (client) => client.name,
      );
    expect(await search('0001')).toEqual([]);

    expect(await t.mutation(internal.setup.reindexClients, {})).toBe(
      'Rubrica aggiornata: 1 scheda cambiata.',
    );
    expect(await search('0001')).toEqual(['Luca Rossi']);
    expect(await search('luca')).toEqual(['Luca Rossi']);
    // Rilanciarla non cambia più nulla.
    expect(await t.mutation(internal.setup.reindexClients, {})).toBe(
      'Rubrica aggiornata: 0 schede cambiate.',
    );
  });
});
