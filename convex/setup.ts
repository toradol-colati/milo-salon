/**
 * Funzioni di servizio per chi gestisce l'app. Sono tutte `internal`: non si
 * possono chiamare dall'app o da internet, solo con le credenziali del
 * deployment, da terminale:
 *
 *   npx convex run setup:createAdmin '{"email":"…","password":"…","name":"Milo"}'
 *   npx convex run setup:setPassword '{"email":"…","password":"…"}'
 *   npx convex run setup:resetTwoFactor '{"email":"…"}'
 *   npx convex run setup:seedDemo
 *   npx convex run setup:reindexClients
 */
import { betterAuth } from 'better-auth/minimal';
import { v } from 'convex/values';

import { DEFAULT_SERVICES, DEFAULT_SETTINGS } from '../shared/defaults';
import { addDays, dateKeyOf, fromShopTime, MINUTE_MS, startOfWeek, weekdayOf } from '../shared/time';
import { internal } from './_generated/api';
import { internalAction, internalMutation, type MutationCtx } from './_generated/server';
import { createAuthOptions } from './auth';
import { buildSearchText, findOrCreateClient } from './clients';
import { passwordProblem } from './lib/passwords';

async function ensureDefaults(ctx: MutationCtx) {
  if ((await ctx.db.query('settings').first()) === null) {
    await ctx.db.insert('settings', DEFAULT_SETTINGS);
  }
  if ((await ctx.db.query('services').first()) === null) {
    for (const [index, service] of DEFAULT_SERVICES.entries()) {
      await ctx.db.insert('services', { ...service, active: true, sortOrder: index + 1 });
    }
  }
}

/** Crea impostazioni e servizi di partenza, se mancano. Si può rilanciare senza danni. */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    await ensureDefaults(ctx);
    return null;
  },
});

export const grantStaff = internalMutation({
  args: { userId: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('staff')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique();
    if (existing === null) {
      await ctx.db.insert('staff', { userId: args.userId, name: args.name, role: 'admin' });
    }
    return null;
  },
});

/** Lunghezza, password di esempio delle istruzioni, elenchi di password rubate. */
async function assertPassword(password: string) {
  const problem = await passwordProblem(password);
  if (problem !== null) {
    throw new Error(problem);
  }
}

type AuthContext = Awaited<
  ReturnType<typeof betterAuth<ReturnType<typeof createAuthOptions>>>['$context']
>;

/** Mette una password nuova e chiude tutti i collegamenti di quell'account. */
async function replacePassword(authContext: AuthContext, userId: string, password: string) {
  const hash = await authContext.password.hash(password);
  await authContext.internalAdapter.updatePassword(userId, hash);
  await authContext.internalAdapter.deleteUserSessions(userId);
}

/**
 * Crea l'account di chi lavora in negozio e lo abilita all'agenda.
 * Dall'app si registrano solo i clienti: questo è l'unico modo di diventare
 * chi gestisce l'agenda.
 */
export const createAdmin = internalAction({
  args: { email: v.string(), password: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    await assertPassword(args.password);
    const email = args.email.trim().toLowerCase();
    const auth = betterAuth(createAuthOptions(ctx, { fromTerminal: true }));
    const authContext = await auth.$context;

    const existing = await authContext.internalAdapter.findUserByEmail(email);
    let userId: string;
    let message: string;
    if (existing !== null) {
      userId = existing.user.id;
      if (existing.user.emailVerified) {
        message = `L'account ${email} esisteva già: ora può usare l'agenda. La password non è cambiata.`;
      } else {
        // Nessuno ha mai dimostrato che l'email sia sua: potrebbe averlo creato
        // un estraneo, con una password che conosce lui. Vale quella di adesso.
        await replacePassword(authContext, userId, args.password);
        await authContext.internalAdapter.updateUser(userId, { emailVerified: true });
        message = `L'account ${email} esisteva ma non era confermato: ora può usare l'agenda, con la password appena scritta.`;
      }
    } else {
      const created = await auth.api.signUpEmail({
        body: { email, password: args.password, name: args.name },
      });
      userId = created.user.id;
      // L'email la garantisce chi crea l'account: niente codice.
      await authContext.internalAdapter.updateUser(userId, { emailVerified: true });
      message = `Account creato per ${email}.`;
    }
    await ctx.runMutation(internal.setup.grantStaff, { userId, name: args.name });
    await ctx.runMutation(internal.setup.seed, {});
    return message;
  },
});

/** Cambia la password di un account e chiude tutte le sue sessioni (telefono perso, password dimenticata). */
export const setPassword = internalAction({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    await assertPassword(args.password);
    const email = args.email.trim().toLowerCase();
    const auth = betterAuth(createAuthOptions(ctx));
    const authContext = await auth.$context;
    const found = await authContext.internalAdapter.findUserByEmail(email);
    if (found === null) {
      throw new Error(`Nessun account con l'email ${email}.`);
    }
    await replacePassword(authContext, found.user.id, args.password);
    // Chi usa il terminale garantisce anche per l'email.
    await authContext.internalAdapter.updateUser(found.user.id, { emailVerified: true });
    // Se l'accesso era sospeso per troppi tentativi, con la password nuova si riparte.
    await ctx.runMutation(internal.signInGuard.unlock, { email });
    return `Password aggiornata per ${email}. Tutti i dispositivi dovranno accedere di nuovo.`;
  },
});

/**
 * Spegne la verifica in due passaggi di un account e chiude le sue sessioni.
 * Serve quando Milo ha perso il telefono con l'app di autenticazione e non ha
 * più i codici di riserva: dopo, entra con la sola password e la riattiva.
 */
export const resetTwoFactor = internalAction({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const auth = betterAuth(createAuthOptions(ctx));
    const authContext = await auth.$context;
    const found = await authContext.internalAdapter.findUserByEmail(email);
    if (found === null) {
      throw new Error(`Nessun account con l'email ${email}.`);
    }
    await authContext.adapter.deleteMany({
      model: 'twoFactor',
      where: [{ field: 'userId', value: found.user.id }],
    });
    await authContext.internalAdapter.updateUser(found.user.id, { twoFactorEnabled: false });
    await authContext.internalAdapter.deleteUserSessions(found.user.id);
    return `Verifica in due passaggi spenta per ${email}. Tutti i dispositivi dovranno accedere di nuovo.`;
  },
});

const DEMO_CLIENTS: [name: string, phone: string][] = [
  ['Luca Rossi', '333 000 0001'],
  ['Giorgio Bianchi', '333 000 0002'],
  ['Marco Trevisan', ''],
  ['Andrea Pavan', '333 000 0004'],
  ['Simone Conte', '333 000 0005'],
  ['Davide Ferri', ''],
  ['Tommaso Greco', '333 000 0007'],
  ['Paolo Villa', '333 000 0008'],
  ['Matteo Leone', '333 000 0009'],
  ['Nicolò Sartori', ''],
];

/** Orari di inizio (minuti dalla mezzanotte) della giornata tipo usata per i dati di esempio. */
const DEMO_DAY = [540, 585, 630, 660, 705, 900, 945, 990, 1020, 1065, 1110];

/**
 * Riempie l'agenda con clienti e appuntamenti inventati, per mostrare l'app.
 * Funziona solo su un database senza clienti, così non si mescola ai dati veri.
 */
export const seedDemo = internalMutation({
  args: {},
  handler: async (ctx) => {
    if ((await ctx.db.query('clients').first()) !== null) {
      throw new Error('Ci sono già dei clienti: i dati di esempio si caricano solo su un database vuoto.');
    }
    await ensureDefaults(ctx);
    const services = (await ctx.db.query('services').take(50))
      .filter((service) => service.active)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const clientIds = [];
    for (const [name, phone] of DEMO_CLIENTS) {
      clientIds.push((await findOrCreateClient(ctx, { name, phone })).id);
    }

    const now = Date.now();
    const monday = startOfWeek(dateKeyOf(now));
    let created = 0;
    for (let dayIndex = 0; dayIndex < 14; dayIndex++) {
      const dateKey = addDays(monday, dayIndex);
      if (weekdayOf(dateKey) === 6) continue;
      let busyUntil = 0;
      for (const [slotIndex, minutes] of DEMO_DAY.entries()) {
        // Qualche buco diverso ogni giorno, per un'agenda credibile.
        if ((dayIndex * 3 + slotIndex * 5) % 7 < 2) continue;
        const service = services[(dayIndex + slotIndex) % services.length];
        const start = fromShopTime(dateKey, minutes);
        if (start < busyUntil) continue;
        const end = start + service.durationMinutes * MINUTE_MS;
        busyUntil = end;
        await ctx.db.insert('appointments', {
          clientId: clientIds[(dayIndex * 4 + slotIndex) % clientIds.length],
          serviceId: service._id,
          start,
          end,
          status: end < now ? 'completed' : 'confirmed',
          source: 'staff',
        });
        created += 1;
      }
    }
    return `Creati ${clientIds.length} clienti e ${created} appuntamenti di esempio.`;
  },
});

/**
 * Ricalcola il testo di ricerca di tutti i clienti. Serve solo quando cambia
 * il modo in cui la rubrica cerca: le schede salvate prima vanno aggiornate.
 * Si può rilanciare senza danni. Lavora in una volta sola, quindi va bene
 * fino a qualche migliaio di clienti.
 */
export const reindexClients = internalMutation({
  args: {},
  handler: async (ctx) => {
    let updated = 0;
    for await (const client of ctx.db.query('clients')) {
      const searchText = buildSearchText(client.name, client.phone);
      if (searchText !== client.searchText) {
        await ctx.db.patch('clients', client._id, { searchText });
        updated += 1;
      }
    }
    return `Rubrica aggiornata: ${updated} ${updated === 1 ? 'scheda cambiata' : 'schede cambiate'}.`;
  },
});
