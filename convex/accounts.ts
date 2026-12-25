/**
 * Il punto d'incontro tra gli account (tabelle di Better Auth) e il resto
 * dell'app. Le chiamano le rotte di accesso (convex/auth.ts) e le pulizie
 * notturne: dall'app non si raggiungono.
 */
import { v } from 'convex/values';

import { components, internal } from './_generated/api';
import { internalMutation } from './_generated/server';
import { findCustomer } from './lib/access';
import { deleteAuthUser, rememberRestriction, type AuthUser } from './lib/accounts';
import { CUSTOMER_ACTOR, recordAudit } from './lib/audit';
import { emailReady } from './lib/email';
import { DAY_MS, hitLimit, HOUR_MS } from './lib/limits';
import { loadSettings } from './settings';

/** Codici che uno stesso indirizzo può ricevere in un'ora. */
const CODES_PER_EMAIL = 5;
/** Tetto per tutti: chi volesse esaurire le email del giorno trova un muro prima. */
const CODES_PER_HOUR = 60;
const SIGN_UPS_PER_HOUR = 40;

/** Quanto resta un account che non ha mai scritto il codice. */
const UNVERIFIED_KEEP_MS = 7 * DAY_MS;
/** Quanto resta un account verificato che non ha mai completato il profilo. */
const NO_PROFILE_KEEP_MS = 30 * DAY_MS;

export const signUpAllowed = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { bookingEnabled } = await loadSettings(ctx);
    const allowed =
      bookingEnabled === true &&
      emailReady() &&
      (await hitLimit(ctx, 'sign-up', SIGN_UPS_PER_HOUR, HOUR_MS));
    return { allowed };
  },
});

export const codeAllowed = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, args) => ({
    allowed: await hitLimit(ctx, `code:${args.key}`, CODES_PER_EMAIL, HOUR_MS),
  }),
});

export const queueCode = internalMutation({
  args: { to: v.string(), code: v.string() },
  handler: async (ctx, args) => {
    if (!(await hitLimit(ctx, 'codes', CODES_PER_HOUR, HOUR_MS))) {
      // Nessun errore a chi chiede: direbbe che l'indirizzo esiste.
      console.error('Troppi codici in un’ora: questo non è partito.');
      return null;
    }
    await ctx.scheduler.runAfter(0, internal.emails.sendCode, args);
    return null;
  },
});

export const passwordChanged = internalMutation({
  args: { userId: v.string(), email: v.string() },
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.signInGuard.unlock, { email: args.email });
    await ctx.runMutation(internal.audit.recordAuth, {
      userId: args.userId,
      action: 'auth.password',
    });
    await ctx.scheduler.runAfter(0, internal.emails.sendNotice, {
      to: args.email,
      kind: 'password',
    });
    return null;
  },
});

export const emailChanged = internalMutation({
  args: { userId: v.string(), email: v.string(), previousEmail: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const client = await findCustomer(ctx, args.userId);
    if (client !== null) await ctx.db.patch('clients', client._id, { email: args.email });
    await ctx.runMutation(internal.audit.recordAuth, { userId: args.userId, action: 'auth.email' });
    if (args.previousEmail !== undefined && args.previousEmail !== args.email) {
      await ctx.scheduler.runAfter(0, internal.emails.sendNotice, {
        to: args.previousEmail,
        kind: 'email',
      });
    }
    return null;
  },
});

/** Un blocco di appuntamenti alla volta: un cliente di dieci anni ne ha qualche centinaio. */
const ERASE_BATCH = 500;

/**
 * Cancella per sempre la scheda di un cliente che toglie il suo account, con
 * tutti gli appuntamenti: niente cestino, l'ha chiesto lui. Gli orari futuri
 * tornano liberi e nel registro resta quanti erano, senza dire di chi. Se
 * poteva prenotare solo chiamando, resta per un po' l'impronta dell'email.
 */
export const eraseCustomer = internalMutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const staff = await ctx.db
      .query('staff')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique();
    if (staff !== null) {
      throw new Error('L’account di chi lavora in negozio non si cancella dall’app.');
    }
    const now = Date.now();
    const client = await findCustomer(ctx, args.userId);
    if (client !== null) {
      await rememberRestriction(ctx, client);
      const appointments = await ctx.db
        .query('appointments')
        .withIndex('by_client_start', (q) => q.eq('clientId', client._id))
        .order('desc')
        .take(ERASE_BATCH);
      for (const appointment of appointments) {
        await ctx.db.delete('appointments', appointment._id);
      }
      if (appointments.length === ERASE_BATCH) {
        await ctx.scheduler.runAfter(0, internal.accounts.eraseAppointments, {
          clientId: client._id,
        });
      }
      await ctx.db.delete('clients', client._id);
      const upcoming = appointments.filter(
        (appointment) => appointment.status === 'confirmed' && appointment.start > now,
      ).length;
      await recordAudit(ctx, CUSTOMER_ACTOR, 'customer.leave', {
        clientId: client._id,
        details: { upcoming },
      });
    }
    const trashed = await ctx.db
      .query('trash')
      .withIndex('by_userId', (q) => q.eq('client.userId', args.userId))
      .take(10);
    for (const item of trashed) {
      await rememberRestriction(ctx, item.client);
      await ctx.db.delete('trash', item._id);
      await recordAudit(ctx, CUSTOMER_ACTOR, 'customer.leave', { clientId: item.clientId });
    }
    await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input: { model: 'twoFactor', where: [{ field: 'userId', value: args.userId }] },
      paginationOpts: { cursor: null, numItems: 10 },
    });
    return null;
  },
});

/** Il seguito di `eraseCustomer`, quando gli appuntamenti sono troppi per una volta sola. */
export const eraseAppointments = internalMutation({
  args: { clientId: v.id('clients') },
  handler: async (ctx, args) => {
    const appointments = await ctx.db
      .query('appointments')
      .withIndex('by_client_start', (q) => q.eq('clientId', args.clientId))
      .take(ERASE_BATCH);
    for (const appointment of appointments) {
      await ctx.db.delete('appointments', appointment._id);
    }
    if (appointments.length === ERASE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.accounts.eraseAppointments, args);
    }
    return null;
  },
});

const PURGE_BATCH = 200;

/** Pulizia quotidiana: collegamenti e codici scaduti, conteggi e blocchi vecchi (convex/crons.ts). */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const clean = async (
      input:
        | { model: 'session' | 'verification'; where: { field: 'expiresAt'; operator: 'lt'; value: number }[] }
        | { model: 'rateLimit'; where: { field: 'lastRequest'; operator: 'lt'; value: number }[] },
    ): Promise<boolean> => {
      const result: { isDone: boolean } = await ctx.runMutation(
        components.betterAuth.adapter.deleteMany,
        { input, paginationOpts: { cursor: null, numItems: PURGE_BATCH } },
      );
      return result.isDone;
    };
    const done = [
      await clean({ model: 'session', where: [{ field: 'expiresAt', operator: 'lt', value: now }] }),
      await clean({
        model: 'verification',
        where: [{ field: 'expiresAt', operator: 'lt', value: now }],
      }),
      await clean({
        model: 'rateLimit',
        where: [{ field: 'lastRequest', operator: 'lt', value: now - DAY_MS }],
      }),
    ];
    const limits = await ctx.db
      .query('limits')
      .withIndex('by_until', (q) => q.lt('until', now))
      .take(PURGE_BATCH);
    for (const row of limits) {
      await ctx.db.delete('limits', row._id);
    }
    const restrictions = await ctx.db
      .query('restrictions')
      .withIndex('by_until', (q) => q.lt('until', now))
      .take(PURGE_BATCH);
    for (const row of restrictions) {
      await ctx.db.delete('restrictions', row._id);
    }
    if (
      done.includes(false) ||
      limits.length === PURGE_BATCH ||
      restrictions.length === PURGE_BATCH
    ) {
      await ctx.scheduler.runAfter(0, internal.accounts.purgeExpired, {});
    }
    return null;
  },
});

/**
 * Pulizia settimanale: toglie gli account mai verificati o rimasti senza
 * profilo. Sono dati di persone che non sono diventate clienti: tenerli non
 * serve a nulla.
 */
export const purgeUnused = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const users: { page: AuthUser[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(
      components.betterAuth.adapter.findMany,
      { model: 'user', paginationOpts: { cursor: args.cursor ?? null, numItems: 50 } },
    );
    for (const user of users.page) {
      const age = now - user.createdAt;
      if (age < (user.emailVerified ? NO_PROFILE_KEEP_MS : UNVERIFIED_KEEP_MS)) continue;
      const [staff, client, trashed] = await Promise.all([
        ctx.db
          .query('staff')
          .withIndex('by_userId', (q) => q.eq('userId', user._id))
          .unique(),
        findCustomer(ctx, user._id),
        ctx.db
          .query('trash')
          .withIndex('by_userId', (q) => q.eq('client.userId', user._id))
          .first(),
      ]);
      if (staff === null && client === null && trashed === null) {
        await deleteAuthUser(ctx, user._id);
      }
    }
    if (!users.isDone) {
      await ctx.scheduler.runAfter(0, internal.accounts.purgeUnused, {
        cursor: users.continueCursor,
      });
    }
    return null;
  },
});
