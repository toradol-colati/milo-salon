import { afterEach, describe, expect, it, vi } from 'vitest';

import { RESTRICTION_KEEP_DAYS } from '../shared/defaults';
import { PRIVACY_VERSION } from '../shared/privacy';
import { addMonths, dateKeyOf, fromShopTime } from '../shared/time';
import { api, components, internal } from './_generated/api';
import { deleteAuthUser } from './lib/accounts';
import {
  at,
  expectAppError,
  FIRST_PAGE,
  MONDAY,
  openAccount,
  openCustomer,
  setupOpenShop,
  setupShop,
  TUESDAY,
} from './test.setup';

const ANNA = { name: 'Anna Verdi', email: 'anna@example.com', phone: '333 000 0009' };
const FORM = { name: 'Anna Verdi', phone: '333 000 0009', privacyVersion: PRIVACY_VERSION };

type Shop = Awaited<ReturnType<typeof setupShop>>;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function accountExists(shop: Shop, userId: string) {
  return await shop.t.run(async (ctx) => {
    const user: unknown = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: 'user',
      where: [{ field: '_id', value: userId }],
    });
    const session: unknown = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: 'session',
      where: [{ field: 'userId', value: userId }],
    });
    return user !== null || session !== null;
  });
}

const names = async (shop: Shop) =>
  (await shop.milo.query(api.clients.list, { search: '', paginationOpts: FIRST_PAGE })).page.map(
    (client) => client.name,
  );

describe('registrazione', () => {
  it('crea la scheda e annota quale informativa ha letto', async () => {
    const shop = await setupOpenShop();
    const { clientId } = await openCustomer(shop.t, ANNA);
    const client = await shop.t.run(async (ctx) => await ctx.db.get('clients', clientId));
    expect(client).toMatchObject({
      name: 'Anna Verdi',
      phone: '+393330000009',
      email: 'anna@example.com',
      privacyVersion: PRIVACY_VERSION,
    });
    expect(client?.privacyAcceptedAt).toBeTypeOf('number');
  });

  it('si collega alla scheda che ha la stessa email verificata', async () => {
    const shop = await setupOpenShop();
    const { clients, milo } = shop;
    await milo.mutation(api.clients.update, {
      id: clients.luca,
      name: 'Luca Rossi',
      phone: '333 000 0001',
      email: 'Luca@Example.com',
    });
    const { clientId, caller } = await openCustomer(shop.t, {
      name: 'Luca R.',
      email: 'luca@example.com',
      phone: '333 999 9999',
    });
    expect(clientId).toBe(clients.luca);
    // Resta ciò che Milo aveva scritto.
    expect(await caller.query(api.customer.profile, {})).toMatchObject({
      name: 'Luca Rossi',
      phone: '+393330000001',
    });
  });

  it('il solo numero di telefono non apre la scheda di un altro', async () => {
    const shop = await setupOpenShop();
    const { clients, milo, services } = shop;
    await milo.mutation(api.appointments.create, {
      clientId: clients.luca,
      serviceId: services.cut,
      start: at(MONDAY, 9),
    });
    const stranger = await openCustomer(shop.t, { ...ANNA, phone: '333 000 0001' });
    expect(stranger.clientId).not.toBe(clients.luca);
    const mine = await stranger.caller.query(api.customer.appointments, { now: at(MONDAY, 0) });
    expect(mine).toEqual({ upcoming: [], past: [] });
    // Milo vede le due schede con lo stesso numero, e decide lui.
    expect((await milo.query(api.clients.get, { id: clients.luca }))?.duplicates).toEqual([
      { _id: stranger.clientId, name: 'Anna Verdi', hasAccount: true },
    ]);
    // Se Milo scrive quel numero al volo, l'appuntamento va alla scheda scritta da lui.
    const id = await milo.mutation(api.appointments.create, {
      newClient: { name: 'Luca', phone: '333 000 0001' },
      serviceId: services.cut,
      start: at(MONDAY, 10),
    });
    expect((await milo.query(api.appointments.get, { id }))?.client._id).toBe(clients.luca);
  });

  it('chi si registra con nome e numero di un altro non riceve i suoi appuntamenti', async () => {
    const shop = await setupOpenShop();
    const impostor = await openCustomer(shop.t, { ...ANNA, name: 'Eva', phone: '333 000 0088' });
    await impostor.caller.mutation(api.customer.updateProfile, { name: ANNA.name, phone: ANNA.phone });
    const quick = (hours: number, phoneOwner?: 'same' | 'other') =>
      shop.milo.mutation(api.appointments.create, {
        newClient: { name: ANNA.name, phone: ANNA.phone, phoneOwner },
        serviceId: shop.services.cut,
        start: at(MONDAY, hours),
      });
    const clientOf = async (id: Awaited<ReturnType<typeof quick>>) =>
      (await shop.milo.query(api.appointments.get, { id }))?.client._id;
    const seen = async () =>
      (await impostor.caller.query(api.customer.appointments, { now: at(MONDAY, 0) })).upcoming.length;

    // Nemmeno il nome uguale basta: decide Milo, e finché non lo fa non si salva nulla.
    await expectAppError(quick(9), 'CONFIRM_CLIENT');
    expect(await names(shop)).toHaveLength(3);
    const other = await clientOf(await quick(9, 'other'));
    expect(other).not.toBe(impostor.clientId);
    expect(await seen()).toBe(0);
    // Da qui in poi quel numero porta alla scheda scritta da Milo, senza altre domande.
    expect(await clientOf(await quick(10))).toBe(other);
    expect(await seen()).toBe(0);
  });

  it('se Milo conferma che è la stessa persona l’appuntamento va sulla sua scheda', async () => {
    const shop = await setupOpenShop();
    const anna = await openCustomer(shop.t, ANNA);
    const id = await shop.milo.mutation(api.appointments.create, {
      newClient: { name: 'Anna', phone: ANNA.phone, phoneOwner: 'same' },
      serviceId: shop.services.cut,
      start: at(MONDAY, 9),
    });
    expect((await shop.milo.query(api.appointments.get, { id }))?.client._id).toBe(anna.clientId);
    // In rubrica si vede chi ha un account.
    const found = await shop.milo.query(api.clients.suggest, { search: '' });
    expect(found.filter((client) => client.hasAccount).map((client) => client.name)).toEqual([ANNA.name]);
  });

  it('chiede email verificata, telefono, informativa aggiornata e prenotazioni aperte', async () => {
    const shop = await setupOpenShop();
    const unverified = await openAccount(shop.t, { ...account(), emailVerified: false });
    await expectAppError(unverified.caller.mutation(api.customer.enroll, FORM), 'FORBIDDEN');
    const { caller } = await openAccount(shop.t, account('b@example.com'));
    await expectAppError(caller.mutation(api.customer.enroll, { ...FORM, phone: '' }), 'INVALID');
    await expectAppError(
      caller.mutation(api.customer.enroll, { ...FORM, privacyVersion: 'vecchia' }),
      'INVALID',
    );
    await shop.milo.mutation(api.settings.update, { bookingEnabled: false });
    await expectAppError(caller.mutation(api.customer.enroll, FORM), 'CALL_SHOP');
    await expectAppError(shop.milo.mutation(api.customer.enroll, FORM), 'INVALID');
  });

  it('rifarla non crea una seconda scheda', async () => {
    const shop = await setupOpenShop();
    const { caller } = await openCustomer(shop.t, ANNA);
    await caller.mutation(api.customer.enroll, FORM);
    expect((await names(shop)).filter((name) => name === 'Anna Verdi')).toHaveLength(1);
  });

  it('chi Milo ha messo nel cestino non rientra da una scheda nuova', async () => {
    const shop = await setupOpenShop();
    const { caller, clientId } = await openCustomer(shop.t, ANNA);
    const trashId = (await shop.milo.mutation(api.clients.remove, { id: clientId }))!;
    await expectAppError(caller.query(api.customer.profile, {}), 'FORBIDDEN');
    await expectAppError(caller.mutation(api.customer.enroll, FORM), 'CALL_SHOP');
    // Ripresa dal cestino, la scheda è di nuovo collegata.
    await shop.milo.mutation(api.trash.restore, { id: trashId });
    expect(await caller.query(api.customer.profile, {})).toMatchObject({ name: 'Anna Verdi' });
  });
});

function account(email = 'a@example.com') {
  return { name: 'Anna Verdi', email };
}

describe('profilo', () => {
  it('cambia nome, telefono e promemoria, e nient’altro', async () => {
    const shop = await setupOpenShop();
    const { caller, clientId } = await openCustomer(shop.t, ANNA);
    await caller.mutation(api.customer.updateProfile, { name: 'Anna Neri', remindersOff: true });
    await caller.mutation(api.customer.updateProfile, { phone: '333 000 0099' });
    expect(await caller.query(api.customer.profile, {})).toEqual({
      name: 'Anna Neri',
      phone: '+393330000099',
      remindersOff: true,
      mustCall: false,
    });
    await expectAppError(caller.mutation(api.customer.updateProfile, { phone: '' }), 'INVALID');
    await expectAppError(caller.mutation(api.customer.updateProfile, { name: ' ' }), 'INVALID');
    // L'email è quella con cui entra: Milo non la può cambiare.
    await expectAppError(
      shop.milo.mutation(api.clients.update, { id: clientId, name: 'Anna Neri', email: 'x@example.com' }),
      'INVALID',
    );
  });

  it('scarica i suoi dati, con quello che il negozio ha scritto di lui', async () => {
    const shop = await setupOpenShop();
    const { caller, clientId } = await openCustomer(shop.t, ANNA);
    await shop.milo.mutation(api.clients.update, {
      id: clientId,
      name: ANNA.name,
      phone: ANNA.phone,
      email: ANNA.email,
      notes: 'Sfumatura bassa',
    });
    const data = await caller.mutation(api.customer.exportData, {});
    expect(data.cliente).toMatchObject({ nome: 'Anna Verdi', note: 'Sfumatura bassa', ha_un_account: true });
    expect(JSON.stringify(data)).not.toContain('Luca');
  });
});

describe('cancellazione', () => {
  it('cancellare l’account toglie scheda e appuntamenti senza passare dal cestino', async () => {
    const shop = await setupOpenShop();
    const { userId, clientId } = await openCustomer(shop.t, ANNA);
    const future = fromShopTime(dateKeyOf(Date.now() + 30 * 24 * 3600 * 1000), 600);
    await shop.milo.mutation(api.appointments.create, {
      clientId,
      serviceId: shop.services.cut,
      start: future,
      force: true,
    });
    await shop.t.mutation(internal.accounts.eraseCustomer, { userId });
    const left = await shop.t.run(async (ctx) => ({
      appointments: (await ctx.db.query('appointments').collect()).length,
      trash: (await ctx.db.query('trash').collect()).length,
      client: await ctx.db.get('clients', clientId),
      audit: JSON.stringify(await ctx.db.query('auditLog').collect()),
    }));
    expect(left).toMatchObject({ appointments: 0, trash: 0, client: null });
    expect(left.audit).not.toMatch(/Anna|anna@/);
    const { page } = await shop.milo.query(api.audit.list, { paginationOpts: FIRST_PAGE });
    expect(page[0].text).toBe(
      'Un cliente ha cancellato il suo account: 1 appuntamento futuro tolto dall’agenda',
    );
  });

  /** Cancella l'account come fa la rotta di Better Auth: prima la scheda, poi l'utente. */
  const leave = async (shop: Shop, userId: string) => {
    await shop.t.mutation(internal.accounts.eraseCustomer, { userId });
    await shop.t.run(async (ctx) => {
      await deleteAuthUser(ctx, userId);
    });
  };
  const restrictions = (shop: Shop) =>
    shop.t.run(async (ctx) => await ctx.db.query('restrictions').collect());

  it('cancellare l’account e rifarlo non toglie il blocco, e Milo può toglierlo', async () => {
    const shop = await setupOpenShop();
    const before = await openCustomer(shop.t, ANNA);
    await shop.milo.mutation(api.clients.setBookingBlocked, { id: before.clientId, blocked: true });
    await leave(shop, before.userId);
    // Resta solo l'impronta dell'email: niente nome, telefono o indirizzo.
    const kept = await restrictions(shop);
    expect(kept).toHaveLength(1);
    expect(JSON.stringify(kept)).not.toMatch(/anna|333/i);

    const again = await openCustomer(shop.t, { ...ANNA, email: 'Anna@example.com' });
    expect(await again.caller.query(api.customer.profile, {})).toMatchObject({ mustCall: true });
    expect(await restrictions(shop)).toEqual([]);
    await shop.milo.mutation(api.clients.setBookingBlocked, { id: again.clientId, blocked: false });
    expect(await again.caller.query(api.customer.profile, {})).toMatchObject({ mustCall: false });
  });

  it('vale anche per le troppe assenze, e per la scheda che Milo riscrive con quell’email', async () => {
    const shop = await setupOpenShop();
    await shop.milo.mutation(api.settings.update, { noShowLimit: 2 });
    const before = await openCustomer(shop.t, ANNA);
    await shop.t.run(async (ctx) => ctx.db.patch('clients', before.clientId, { noShowCount: 2 }));
    await leave(shop, before.userId);
    await shop.milo.mutation(api.clients.create, { name: 'Anna', email: ANNA.email });
    const again = await openCustomer(shop.t, ANNA);
    expect(await again.caller.query(api.customer.profile, {})).toMatchObject({ name: 'Anna', mustCall: true });
  });

  it('il blocco vale anche se la scheda era nel cestino', async () => {
    const shop = await setupOpenShop();
    const before = await openCustomer(shop.t, ANNA);
    await shop.milo.mutation(api.clients.setBookingBlocked, { id: before.clientId, blocked: true });
    await shop.milo.mutation(api.clients.remove, { id: before.clientId });
    await leave(shop, before.userId);
    expect(await restrictions(shop)).toHaveLength(1);
  });

  it('di chi poteva prenotare non resta nulla, e il ricordo degli altri scade', async () => {
    const shop = await setupOpenShop();
    await shop.milo.mutation(api.settings.update, { noShowLimit: 2 });
    const free = await openCustomer(shop.t, ANNA);
    await shop.t.run(async (ctx) => ctx.db.patch('clients', free.clientId, { noShowCount: 1 }));
    await leave(shop, free.userId);
    expect(await restrictions(shop)).toEqual([]);

    const blocked = await openCustomer(shop.t, ANNA);
    await shop.milo.mutation(api.clients.setBookingBlocked, { id: blocked.clientId, blocked: true });
    await leave(shop, blocked.userId);
    const day = 24 * 3600 * 1000;
    const start = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(start + (RESTRICTION_KEEP_DAYS - 1) * day);
    await shop.t.mutation(internal.accounts.purgeExpired, {});
    expect(await restrictions(shop)).toHaveLength(1);
    vi.setSystemTime(start + (RESTRICTION_KEEP_DAYS + 1) * day);
    await shop.t.mutation(internal.accounts.purgeExpired, {});
    expect(await restrictions(shop)).toEqual([]);
  });

  it('chi lavora in negozio non può cancellarsi per sbaglio', async () => {
    const shop = await setupOpenShop();
    await expect(
      shop.t.mutation(internal.accounts.eraseCustomer, { userId: 'user-milo' }),
    ).rejects.toThrow('non si cancella dall’app');
  });

  it('svuotare il cestino toglie anche l’account', async () => {
    const shop = await setupOpenShop();
    const { userId, clientId } = await openCustomer(shop.t, ANNA);
    const id = (await shop.milo.mutation(api.clients.remove, { id: clientId }))!;
    expect(await accountExists(shop, userId)).toBe(true);
    await shop.milo.mutation(api.trash.erase, { id });
    expect(await accountExists(shop, userId)).toBe(false);
  });

  it('le schede ferme da più dei mesi scelti finiscono nel cestino, le altre restano', async () => {
    const shop = await setupShop();
    const { t, milo, clients, services } = shop;
    const now = Date.now();
    const visit = (clientId: typeof clients.luca, start: number) =>
      t.run(async (ctx) => {
        await ctx.db.insert('appointments', {
          clientId,
          serviceId: services.cut,
          start,
          end: start + 1_800_000,
          status: 'completed',
          source: 'staff',
        });
      });
    await visit(clients.luca, now);
    vi.useFakeTimers();
    vi.setSystemTime(fromShopTime(addMonths(dateKeyOf(now), 13), 0));
    await visit(clients.nicolo, Date.now() - 24 * 3600 * 1000);

    // Finché Milo non sceglie per quanto tenerle, non si tocca nulla.
    await t.mutation(internal.clients.expireInactive, {});
    expect(await names(shop)).toHaveLength(2);
    await milo.mutation(api.settings.update, { retentionMonths: 12 });
    await t.mutation(internal.clients.expireInactive, {});
    expect(await names(shop)).toEqual(['Nicolò Sartori']);
    expect(await milo.query(api.trash.list, {})).toHaveLength(1);
  });

  it('gli account mai usati si cancellano da soli, quelli con una scheda no', async () => {
    const shop = await setupOpenShop();
    const customer = await openCustomer(shop.t, ANNA);
    const unverified = await openAccount(shop.t, { name: 'X', email: 'x@example.com', emailVerified: false });
    const idle = await openAccount(shop.t, { name: 'Y', email: 'y@example.com' });
    const day = 24 * 3600 * 1000;
    const start = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(start + 8 * day);
    await shop.t.mutation(internal.accounts.purgeUnused, {});
    expect(await accountExists(shop, unverified.userId)).toBe(false);
    expect(await accountExists(shop, idle.userId)).toBe(true);
    vi.setSystemTime(start + 31 * day);
    await shop.t.mutation(internal.accounts.purgeUnused, {});
    expect(await accountExists(shop, idle.userId)).toBe(false);
    expect(await accountExists(shop, customer.userId)).toBe(true);
  });
});

describe('clients.merge', () => {
  it('unisce storico, note, assenze e account', async () => {
    const shop = await setupOpenShop();
    const { milo, clients, services } = shop;
    await milo.mutation(api.clients.update, {
      id: clients.luca,
      name: 'Luca Rossi',
      phone: '333 000 0001',
      notes: 'Allergico al lattice',
    });
    const old = await milo.mutation(api.appointments.create, {
      clientId: clients.luca,
      serviceId: services.cut,
      start: at(MONDAY, 9),
    });
    await milo.mutation(api.appointments.setStatus, { id: old, status: 'no_show' });
    const { clientId, caller } = await openCustomer(shop.t, {
      name: 'Luca',
      email: 'luca@example.com',
      phone: '333 000 0001',
    });
    await milo.mutation(api.appointments.create, {
      clientId,
      serviceId: services.cut,
      start: at(TUESDAY, 9),
    });
    await milo.mutation(api.clients.merge, { from: clientId, into: clients.luca });

    const merged = await milo.query(api.clients.get, { id: clients.luca });
    expect(merged?.client).toMatchObject({
      name: 'Luca Rossi',
      email: 'luca@example.com',
      notes: 'Allergico al lattice',
      noShowCount: 1,
      hasAccount: true,
    });
    expect(merged?.history).toHaveLength(2);
    expect(merged?.duplicates).toEqual([]);
    expect(await milo.query(api.clients.get, { id: clientId })).toBeNull();
    // Il cliente continua a entrare, e ora trova tutto il suo storico.
    const mine = await caller.query(api.customer.appointments, { now: at(MONDAY, 0) });
    expect([...mine.upcoming, ...mine.past]).toHaveLength(1);
    expect(await caller.query(api.customer.profile, {})).toMatchObject({ name: 'Luca Rossi' });
  });

  it('non unisce due account, né una scheda con sé stessa', async () => {
    const shop = await setupOpenShop();
    const a = await openCustomer(shop.t, ANNA);
    const b = await openCustomer(shop.t, { ...ANNA, email: 'anna2@example.com' });
    const merge = (from: typeof a.clientId, into: typeof a.clientId) =>
      shop.milo.mutation(api.clients.merge, { from, into });
    await expectAppError(merge(a.clientId, b.clientId), 'INVALID');
    await expectAppError(merge(a.clientId, a.clientId), 'INVALID');
  });
});

describe('apertura delle prenotazioni', () => {
  it('chiede prima tutto ciò che serve, e dopo non lo lascia svuotare', async () => {
    const shop = await setupShop();
    const { milo } = shop;
    const open = () => milo.mutation(api.settings.update, { bookingEnabled: true });
    expect(await expectAppError(open(), 'INVALID')).toBe(
      'Per aprire le prenotazioni manca: indirizzo del negozio, telefono del negozio, titolare dei dati, email per le richieste sulla privacy, per quanto conservare le schede, servizio di invio delle email.',
    );
    await milo.mutation(api.settings.update, {
      address: 'Via Roma 1',
      phone: '0422 123456',
      legalName: 'Milo',
      privacyEmail: 'privacy@example.com',
      retentionMonths: 24,
    });
    expect(await expectAppError(open(), 'INVALID')).toBe(
      'Per aprire le prenotazioni manca: servizio di invio delle email.',
    );
    vi.stubEnv('RESEND_API_KEY', 'x');
    vi.stubEnv('EMAIL_FROM', 'x@example.com');
    await open();
    await expectAppError(milo.mutation(api.settings.update, { legalName: '' }), 'INVALID');
    await expectAppError(milo.mutation(api.settings.update, { retentionMonths: null }), 'INVALID');
  });
});
