import {
  ConvexReactClient,
  useConvexAuth,
  usePaginatedQuery,
  useQuery,
  type PaginatedQueryArgs,
  type PaginatedQueryReference,
} from 'convex/react';
import type { FunctionReference, FunctionReturnType, OptionalRestArgs } from 'convex/server';

import { api } from '@convex/_generated/api';

import { convexUrl } from './config';
import { useKeepWarm } from './query-cache';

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
 * Il collegamento a Convex. Parte subito, anche senza un account: chi non è
 * ancora entrato vede servizi e orari liberi. Le letture che chiedono una
 * sessione aspettano da sé che ci sia (`useSessionQuery`).
 */
export const convex =
  convexUrl === undefined
    ? null
    : new ConvexReactClient(convexUrl, {
        unsavedChangesWarning: false,
        logger,
      });

/**
 * Chi è collegato, secondo il server: `undefined` mentre arriva la risposta,
 * `null` se la sessione non c'è o è stata chiusa (da un altro dispositivo, o
 * reimpostando la password).
 */
export function useMe() {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(api.me.get, isAuthenticated ? {} : 'skip');
}

/**
 * Vero quando c'è una sessione e il server la riconosce. Se la sessione viene
 * chiusa mentre l'app è aperta, Convex consegna nello stesso istante il `null`
 * di `me:get` e il rifiuto di tutte le altre query: fermandole qui, le
 * schermate restano in attesa invece di mostrare un errore, finché l'app non
 * torna alla schermata di accesso o riceve la sessione nuova.
 */
function useOpenSession(): boolean {
  const { isAuthenticated } = useConvexAuth();
  return useMe() !== null && isAuthenticated;
}

/**
 * Come `useQuery`, ma resta in attesa quando non c'è una sessione aperta. Nel
 * momento in cui si esce le schermate sono ancora montate per un istante:
 * senza questo le loro query partirebbero senza identità e darebbero errore.
 * La risposta resta pronta per qualche minuto dopo aver lasciato la schermata.
 */
export function useSessionQuery<Query extends FunctionReference<'query'>>(
  query: Query,
  ...args: OptionalRestArgs<Query> | ['skip']
): FunctionReturnType<Query> | undefined {
  const open = useOpenSession();
  const queryArgs = args[0] === 'skip' || !open ? 'skip' : (args[0] ?? {});
  useKeepWarm(query, queryArgs as never);
  return useQuery(query, queryArgs as never);
}

/** Per le poche letture aperte a tutti (vetrina e orari liberi): non aspetta nessuna sessione. */
export function usePublicQuery<Query extends FunctionReference<'query'>>(
  query: Query,
  ...args: OptionalRestArgs<Query> | ['skip']
): FunctionReturnType<Query> | undefined {
  const queryArgs = args[0] === 'skip' ? 'skip' : (args[0] ?? {});
  useKeepWarm(query, queryArgs as never);
  return useQuery(query, queryArgs as never);
}

/**
 * Un elenco che arriva a pagine (rubrica, registro): `results` cresce chiamando
 * `loadMore`. Come `useSessionQuery`, resta in attesa quando non c'è una sessione aperta.
 */
export function useSessionPaginatedQuery<Query extends PaginatedQueryReference>(
  query: Query,
  args: PaginatedQueryArgs<Query> | 'skip',
  pageSize: number,
) {
  const open = useOpenSession();
  return usePaginatedQuery(query, open ? args : 'skip', { initialNumItems: pageSize });
}
