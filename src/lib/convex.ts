import {
  ConvexReactClient,
  useConvexAuth,
  usePaginatedQuery,
  useQuery,
  type PaginatedQueryArgs,
  type PaginatedQueryReference,
} from 'convex/react';
import type { FunctionReference, FunctionReturnType, OptionalRestArgs } from 'convex/server';

import { convexUrl } from './config';

/**
 * Convex scrive in console come errore ogni rifiuto del server, anche quelli
 * previsti ("orario già occupato", "fuori orario"). L'app li mostra già a
 * schermo con parole sue: qui diventano semplici note, così in sviluppo non
 * compare l'avviso rosso sopra i pulsanti. Gli errori veri restano errori.
 */
const logger = {
  logVerbose: () => {},
  log: (...args: unknown[]) => console.log(...args),
  warn: (...args: unknown[]) => console.warn(...args),
  error: (...args: unknown[]) => {
    const expected = typeof args[0] === 'string' && args[0].includes('ConvexError');
    if (expected) {
      console.log(...args);
    } else {
      console.error(...args);
    }
  },
};

/**
 * Il collegamento a Convex. `expectAuth` tiene ferme le query finché l'accesso
 * non è completato: nessuna richiesta parte senza sapere chi la fa.
 */
export const convex =
  convexUrl === undefined
    ? null
    : new ConvexReactClient(convexUrl, {
        expectAuth: true,
        unsavedChangesWarning: false,
        logger,
      });

/**
 * Come `useQuery`, ma resta in attesa quando non c'è una sessione. Nel momento
 * in cui Milo esce le schermate sono ancora montate per un istante: senza
 * questo le loro query partirebbero senza identità e darebbero errore.
 */
export function useStaffQuery<Query extends FunctionReference<'query'>>(
  query: Query,
  ...args: OptionalRestArgs<Query> | ['skip']
): FunctionReturnType<Query> | undefined {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = args[0] === 'skip' || !isAuthenticated ? 'skip' : (args[0] ?? {});
  return useQuery(query, queryArgs as never);
}

/**
 * Un elenco che arriva a pagine (rubrica, registro): `results` cresce chiamando
 * `loadMore`. Come `useStaffQuery`, resta in attesa quando non c'è una sessione.
 */
export function useStaffPaginatedQuery<Query extends PaginatedQueryReference>(
  query: Query,
  args: PaginatedQueryArgs<Query> | 'skip',
  pageSize: number,
) {
  const { isAuthenticated } = useConvexAuth();
  return usePaginatedQuery(query, isAuthenticated ? args : 'skip', { initialNumItems: pageSize });
}
