/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';

import { isAppErrorData, type AppErrorCode } from '../shared/errors';
import { fromShopTime } from '../shared/time';
import { api } from './_generated/api';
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

/**
 * Un database con Milo abilitato, tre servizi (uno non più attivo) e due
 * clienti. `milo` è chi lavora in negozio, `stranger` un account qualunque.
 */
export async function setupShop() {
  const t = convexTest(schema, modules);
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
  const milo = t.withIdentity({ subject: 'user-milo', name: 'Milo', email: 'milo@example.com' });
  const stranger = t.withIdentity({ subject: 'user-altro', name: 'Altro' });
  const luca = await milo.mutation(api.clients.create, { name: 'Luca Rossi', phone: '333 000 0001' });
  const nicolo = await milo.mutation(api.clients.create, { name: 'Nicolò Sartori' });
  return { t, milo, stranger, services, clients: { luca, nicolo } };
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
