/// <reference types="vite/client" />
import betterAuthTest from '@convex-dev/better-auth/test';
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { vi } from 'vitest';

import { isAppErrorData, type AppErrorCode } from '../shared/errors';
import { PRIVACY_VERSION } from '../shared/privacy';
import { fromShopTime } from '../shared/time';
import { api, components } from './_generated/api';
import schema from './schema';

/**
 * I file con funzioni Convex: quelli con un solo punto nel nome, come li vede
 * Convex. Restano fuori i test, le dichiarazioni `.d.ts` e i file `*.config.ts`.
 */
export const modules = Object.fromEntries(
  Object.entries(import.meta.glob('./**/*.*s')).filter(([path]) =>
    /^[^.]+\.[jt]s$/.test(path.slice(path.lastIndexOf('/') + 1)),
  ),
);

/** Un lunedì, un martedì e una domenica d'inverno, e un lunedì d'estate. */
export const MONDAY = '2026-12-21';
export const TUESDAY = '2026-12-22';
export const SUNDAY = '2026-12-27';
export const SUMMER_MONDAY = '2026-07-06';

/** La prima pagina di un elenco a pagine, abbastanza grande da contenere tutto nei test. */
export const FIRST_PAGE = { numItems: 100, cursor: null };

export function at(dateKey: string, hours: number, minutes = 0): number {
  return fromShopTime(dateKey, hours * 60 + minutes);
}

/** Un database vuoto, con accanto le tabelle di Better Auth: è lì che stanno le sessioni. */
export function newDatabase() {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  return t;
}

type TestDatabase = ReturnType<typeof newDatabase>;
type Account = { subject: string; name?: string; email?: string };

let sessionCount = 0;

/** Apre una sessione per un account, come fa Better Auth all'accesso, e ne restituisce l'id. */
export async function openSession(t: TestDatabase, userId: string): Promise<string> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const session: { _id: string } = await ctx.runMutation(components.betterAuth.adapter.create, {
      input: {
        model: 'session',
        data: {
          userId,
          token: `gettone-${++sessionCount}`,
          expiresAt: now + 24 * 60 * 60 * 1000,
          createdAt: now,
          updatedAt: now,
        },
      },
    });
    return session._id;
  });
}

/** Chiude una sessione: è ciò che succede uscendo o scollegando un dispositivo. */
export async function closeSession(t: TestDatabase, sessionId: string): Promise<void> {
  await t.run(async (ctx) => {
    await ctx.runMutation(components.betterAuth.adapter.deleteOne, {
      input: { model: 'session', where: [{ field: '_id', value: sessionId }] },
    });
  });
}

/** Un account collegato: chiama con un gettone che nomina una sessione aperta. */
export async function signIn(t: TestDatabase, account: Account) {
  return t.withIdentity({ ...account, sessionId: await openSession(t, account.subject) });
}

/**
 * Un database con Milo abilitato, tre servizi (uno non più attivo) e due
 * clienti. `milo` è chi lavora in negozio, `stranger` un account qualunque.
 */
export async function setupShop() {
  const t = newDatabase();
  const services = await t.run(async (ctx) => {
    await ctx.db.insert('staff', { userId: 'user-milo', name: 'Milo', role: 'admin' });
    return {
      cut: await ctx.db.insert('services', {
        name: 'Taglio',
        durationMinutes: 30,
        active: true,
        sortOrder: 1,
      }),
      cutAndBeard: await ctx.db.insert('services', {
        name: 'Taglio + barba',
        durationMinutes: 45,
        active: true,
        sortOrder: 2,
      }),
      retired: await ctx.db.insert('services', {
        name: 'Colore',
        durationMinutes: 60,
        active: false,
        sortOrder: 3,
      }),
    };
  });
  const milo = await signIn(t, { subject: 'user-milo', name: 'Milo', email: 'milo@example.com' });
  const stranger = await signIn(t, { subject: 'user-altro', name: 'Altro' });
  const luca = await milo.mutation(api.clients.create, { name: 'Luca Rossi', phone: '333 000 0001' });
  const nicolo = await milo.mutation(api.clients.create, { name: 'Nicolò Sartori' });
  return { t, milo, stranger, services, clients: { luca, nicolo } };
}

/** Impostazioni con cui le prenotazioni dei clienti si possono aprire. */
export const OPEN_FOR_BOOKING = {
  address: 'Via Roma 1, Treviso',
  phone: '0422 123456',
  legalName: 'Milo di Prova',
  privacyEmail: 'privacy@example.com',
  retentionMonths: 24,
  bookingEnabled: true,
};

/** Come `setupShop`, con le prenotazioni aperte e un servizio email finto. */
export async function setupOpenShop() {
  vi.stubEnv('RESEND_API_KEY', 'chiave-di-prova');
  vi.stubEnv('EMAIL_FROM', 'Milo Salon <prova@example.com>');
  const shop = await setupShop();
  await shop.milo.mutation(api.settings.update, OPEN_FOR_BOOKING);
  return shop;
}

/** Un account con l'email verificata (o no), come lo lascia la registrazione, già collegato. */
export async function openAccount(
  t: TestDatabase,
  account: { name: string; email: string; emailVerified?: boolean },
) {
  const userId = await t.run(async (ctx) => {
    const now = Date.now();
    const user: { _id: string } = await ctx.runMutation(components.betterAuth.adapter.create, {
      input: {
        model: 'user',
        data: { emailVerified: true, ...account, createdAt: now, updatedAt: now },
      },
    });
    return user._id;
  });
  const caller = await signIn(t, { subject: userId, name: account.name, email: account.email });
  return { userId, caller };
}

/** Un cliente registrato, con la sua scheda in rubrica. */
export async function openCustomer(
  t: TestDatabase,
  account: { name: string; email: string; phone: string },
) {
  const { userId, caller } = await openAccount(t, { name: account.name, email: account.email });
  await caller.mutation(api.customer.enroll, {
    name: account.name,
    phone: account.phone,
    privacyVersion: PRIVACY_VERSION,
  });
  const clientId = await t.run(async (ctx) => {
    const client = await ctx.db
      .query('clients')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .unique();
    return client!._id;
  });
  return { userId, caller, clientId };
}

/** Controlla che la chiamata fallisca con un errore previsto dell'app, e ne restituisce il messaggio. */
export async function expectAppError(promise: Promise<unknown>, code: AppErrorCode): Promise<string> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  if (caught === undefined) {
    throw new Error(`La chiamata doveva fallire con ${code}, invece è riuscita.`);
  }
  if (!(caught instanceof ConvexError) || !isAppErrorData(caught.data)) {
    throw new Error(`Atteso un errore ${code}, ricevuto: ${String(caught)}`);
  }
  if (caught.data.code !== code) {
    throw new Error(`Atteso ${code}, ricevuto ${caught.data.code}: ${caught.data.message}`);
  }
  return caught.data.message;
}
