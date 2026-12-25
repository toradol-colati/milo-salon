import { getFunctionName, type FunctionReference } from 'convex/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PRIVACY_VERSION } from '../shared/privacy';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import {
  at,
  closeSession,
  expectAppError,
  FIRST_PAGE,
  modules,
  MONDAY,
  openCustomer,
  openSession,
  setupOpenShop,
  setupShop,
} from './test.setup';

type Shop = Awaited<ReturnType<typeof setupShop>>;
type AnyQuery = FunctionReference<'query', 'public', any, any>;
type AnyMutation = FunctionReference<'mutation', 'public', any, any>;

/**
 * Le funzioni aperte a tutti, anche a chi non ha un account. Aggiungerne una è
 * una scelta: può dire solo ciò che il negozio mostrerebbe in vetrina.
 * `me:get` risponde `null` a chi non è collegato.
 */
const PUBLIC_FUNCTIONS = ['me:get', 'booking:shop', 'booking:slots'];

/** Ogni funzione di chi lavora in negozio, con argomenti validi. */
async function protectedCalls(shop: Shop) {
  const appointment = await shop.milo.mutation(api.appointments.create, {
    clientId: shop.clients.luca,
    serviceId: shop.services.cut,
    start: at(MONDAY, 9),
  });
  const { blockId } = await shop.milo.mutation(api.blocks.create, {
    start: at(MONDAY, 12),
    end: at(MONDAY, 13),
    allDay: false,
    cancelAppointments: false,
  });
  // Due schede già nel cestino: una da riprendere, una da cancellare per sempre.
  const trashed: Id<'trash'>[] = [];
  for (const name of ['Da Riprendere', 'Da Cancellare']) {
    const id = await shop.milo.mutation(api.clients.create, { name });
    trashed.push((await shop.milo.mutation(api.clients.remove, { id }))!);
  }
  const queries: [AnyQuery, Record<string, unknown>][] = [
    [api.agenda.range, { from: at(MONDAY, 0), to: at(MONDAY, 24) }],
    [api.appointments.get, { id: appointment }],
    [api.audit.list, { paginationOpts: FIRST_PAGE }],
    [api.blocks.list, { from: at(MONDAY, 0) }],
    [api.blocks.affected, { start: at(MONDAY, 9), end: at(MONDAY, 10) }],
    [api.clients.list, { search: '', paginationOpts: FIRST_PAGE }],
    [api.clients.list, { search: 'luca', paginationOpts: FIRST_PAGE }],
    [api.clients.suggest, { search: '' }],
    [api.clients.suggest, { search: 'luca' }],
    [api.clients.get, { id: shop.clients.luca }],
    [api.trash.list, {}],
    [api.services.list, {}],
    [api.settings.get, {}],
  ];
  const mutations: [AnyMutation, Record<string, unknown>][] = [
    [
      api.appointments.create,
      { clientId: shop.clients.luca, serviceId: shop.services.cut, start: at(MONDAY, 10) },
    ],
    [api.appointments.reschedule, { id: appointment, start: at(MONDAY, 11) }],
    [api.appointments.update, { id: appointment, notes: 'x' }],
    [api.appointments.setStatus, { id: appointment, status: 'cancelled_by_shop' }],
    [
      api.blocks.create,
      { start: at(MONDAY, 15), end: at(MONDAY, 16), allDay: false, cancelAppointments: true },
    ],
    [api.blocks.remove, { id: blockId }],
    [api.clients.create, { name: 'Intruso' }],
    [api.clients.update, { id: shop.clients.luca, name: 'Cambiato' }],
    [api.clients.exportData, { id: shop.clients.luca }],
    [api.clients.setBookingBlocked, { id: shop.clients.luca, blocked: true }],
    [api.clients.merge, { from: shop.clients.nicolo, into: shop.clients.luca }],
    [api.clients.remove, { id: shop.clients.luca }],
    [api.trash.restore, { id: trashed[0] }],
    [api.trash.erase, { id: trashed[1] }],
    [api.services.create, { name: 'Gratis', durationMinutes: 30 }],
    [api.services.update, { id: shop.services.cut, active: false }],
    [api.settings.update, { shopName: 'Hackerato' }],
  ];
  return { appointment, queries, mutations };
}

/** Ogni funzione dei clienti, su un appuntamento di `owner`. */
function customerCalls(shop: Shop, appointment: Id<'appointments'>) {
  const queries: [AnyQuery, Record<string, unknown>][] = [
    [api.customer.profile, {}],
    [api.customer.appointments, { now: at(MONDAY, 0) }],
    [api.booking.get, { id: appointment }],
    [api.booking.slotsForMove, { id: appointment, from: MONDAY, days: 7 }],
  ];
  const mutations: [AnyMutation, Record<string, unknown>][] = [
    [api.booking.create, { serviceId: shop.services.cut, start: at(MONDAY, 10) }],
    [api.booking.move, { id: appointment, start: at(MONDAY, 11) }],
    [api.booking.cancel, { id: appointment }],
    [api.customer.updateProfile, { name: 'Cambiato' }],
    [api.customer.exportData, {}],
  ];
  return { queries, mutations };
}

const ENROLL = {
  name: 'Intruso',
  phone: '333 111 2222',
  privacyVersion: PRIVACY_VERSION,
};

/** Fotografia del database, per verificare che una chiamata rifiutata non abbia scritto nulla. */
async function snapshot(shop: Shop) {
  return await shop.t.run(async (ctx) => ({
    appointments: await ctx.db.query('appointments').collect(),
    auditLog: await ctx.db.query('auditLog').collect(),
    blocks: await ctx.db.query('blocks').collect(),
    clients: await ctx.db.query('clients').collect(),
    limits: await ctx.db.query('limits').collect(),
    services: await ctx.db.query('services').collect(),
    settings: await ctx.db.query('settings').collect(),
    signInFailures: await ctx.db.query('signInFailures').collect(),
    staff: await ctx.db.query('staff').collect(),
    trash: await ctx.db.query('trash').collect(),
  }));
}

const ANNA = { name: 'Anna Verdi', email: 'anna@example.com', phone: '333 000 0009' };

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('controllo degli accessi', () => {
  it('chi non è collegato non legge e non scrive nulla', async () => {
    const shop = await setupShop();
    const { queries, mutations } = await protectedCalls(shop);
    const before = await snapshot(shop);
    for (const [reference, args] of queries) {
      await expectAppError(shop.t.query(reference, args), 'UNAUTHENTICATED');
    }
    for (const [reference, args] of mutations) {
      await expectAppError(shop.t.mutation(reference, args), 'UNAUTHENTICATED');
    }
    expect(await snapshot(shop)).toEqual(before);
  });

  it('un account collegato ma non abilitato non legge e non scrive nulla', async () => {
    const shop = await setupShop();
    const { queries, mutations } = await protectedCalls(shop);
    const before = await snapshot(shop);
    for (const [reference, args] of queries) {
      await expectAppError(shop.stranger.query(reference, args), 'FORBIDDEN');
    }
    for (const [reference, args] of mutations) {
      await expectAppError(shop.stranger.mutation(reference, args), 'FORBIDDEN');
    }
    expect(await snapshot(shop)).toEqual(before);
  });

  it('un cliente non raggiunge nessuna funzione del negozio', async () => {
    const shop = await setupOpenShop();
    const { queries, mutations } = await protectedCalls(shop);
    const { caller } = await openCustomer(shop.t, ANNA);
    const before = await snapshot(shop);
    for (const [reference, args] of queries) {
      await expectAppError(caller.query(reference, args), 'FORBIDDEN');
    }
    for (const [reference, args] of mutations) {
      await expectAppError(caller.mutation(reference, args), 'FORBIDDEN');
    }
    expect(await snapshot(shop)).toEqual(before);
    expect(await caller.query(api.me.get, {})).toEqual({
      name: ANNA.name,
      email: ANNA.email,
      role: 'customer',
    });
  });

  it('le funzioni dei clienti chiedono un account con una scheda e una sessione aperta', async () => {
    const shop = await setupOpenShop();
    const { appointment } = await protectedCalls(shop);
    const { queries, mutations } = customerCalls(shop, appointment);
    const { userId } = await openCustomer(shop.t, ANNA);
    const sessionId = await openSession(shop.t, userId);
    const closed = shop.t.withIdentity({ subject: userId, sessionId });
    await closeSession(shop.t, sessionId);
    const before = await snapshot(shop);
    for (const [caller, code] of [
      [shop.t, 'UNAUTHENTICATED'],
      [closed, 'UNAUTHENTICATED'],
      [shop.stranger, 'FORBIDDEN'],
      // Nemmeno Milo: per lui ci sono le sue funzioni, che scrivono nel registro chi è stato.
      [shop.milo, 'FORBIDDEN'],
    ] as const) {
      for (const [reference, args] of queries) {
        await expectAppError(caller.query(reference, args), code);
      }
      for (const [reference, args] of mutations) {
        await expectAppError(caller.mutation(reference, args), code);
      }
    }
    await expectAppError(shop.t.mutation(api.customer.enroll, ENROLL), 'UNAUTHENTICATED');
    await expectAppError(closed.mutation(api.customer.enroll, ENROLL), 'UNAUTHENTICATED');
    expect(await snapshot(shop)).toEqual(before);
  });

  it('una sessione chiusa non legge e non scrive più, anche se il gettone non è scaduto', async () => {
    const shop = await setupShop();
    const { queries, mutations } = await protectedCalls(shop);
    // Un secondo dispositivo di Milo, poi scollegato dal primo.
    const sessionId = await openSession(shop.t, 'user-milo');
    const phone = shop.t.withIdentity({ subject: 'user-milo', name: 'Milo', sessionId });
    expect(await phone.query(api.me.get, {})).toMatchObject({ role: 'staff' });
    await closeSession(shop.t, sessionId);

    const before = await snapshot(shop);
    for (const [reference, args] of queries) {
      await expectAppError(phone.query(reference, args), 'UNAUTHENTICATED');
    }
    for (const [reference, args] of mutations) {
      await expectAppError(phone.mutation(reference, args), 'UNAUTHENTICATED');
    }
    expect(await snapshot(shop)).toEqual(before);
    expect(await phone.query(api.me.get, {})).toBeNull();
    // Il dispositivo rimasto collegato continua a lavorare.
    expect(await shop.milo.query(api.me.get, {})).toMatchObject({ role: 'staff' });
  });

  it('un gettone che non nomina una sessione non passa', async () => {
    const shop = await setupShop();
    const noSession = shop.t.withIdentity({ subject: 'user-milo', name: 'Milo' });
    await expectAppError(noSession.query(api.settings.get, {}), 'UNAUTHENTICATED');
    await expectAppError(noSession.mutation(api.clients.create, { name: 'Intruso' }), 'UNAUTHENTICATED');
    expect(await noSession.query(api.me.get, {})).toBeNull();
  });

  it('le stesse chiamate riescono a chi lavora in negozio', async () => {
    const shop = await setupShop();
    const { queries, mutations } = await protectedCalls(shop);
    for (const [reference, args] of queries) {
      await shop.milo.query(reference, args);
    }
    for (const [reference, args] of mutations) {
      await shop.milo.mutation(reference, args);
    }
  });

  it('me:get dice chi è collegato senza mai dare errore', async () => {
    const shop = await setupShop();
    expect(await shop.t.query(api.me.get, {})).toBeNull();
    expect(await shop.stranger.query(api.me.get, {})).toMatchObject({ role: 'new' });
    expect(await shop.milo.query(api.me.get, {})).toEqual({
      name: 'Milo',
      email: 'milo@example.com',
      role: 'staff',
    });
  });

  it('l’elenco qui sopra copre tutte le funzioni pubbliche', async () => {
    const shop = await setupShop();
    const { appointment, queries, mutations } = await protectedCalls(shop);
    const customer = customerCalls(shop, appointment);
    const covered = new Set([
      ...PUBLIC_FUNCTIONS,
      'customer:enroll',
      ...[...queries, ...mutations, ...customer.queries, ...customer.mutations].map(
        ([reference]) => getFunctionName(reference),
      ),
    ]);

    // Si caricano tutti i moduli e si cercano le funzioni esportate come pubbliche:
    // una funzione nuova senza controllo degli accessi fa fallire questo test.
    const publicFunctions: string[] = [];
    for (const [path, load] of Object.entries(modules)) {
      if (path.startsWith('./_generated/')) continue;
      const moduleName = path.replace(/^\.\//, '').replace(/\.[jt]s$/, '');
      const exports = (await load()) as Record<string, unknown>;
      for (const [exportName, value] of Object.entries(exports)) {
        if (typeof value === 'function' && (value as { isPublic?: boolean }).isPublic === true) {
          publicFunctions.push(`${moduleName}:${exportName}`);
        }
      }
    }
    expect(publicFunctions.sort()).toEqual([...covered].sort());
  });
});
