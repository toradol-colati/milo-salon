import { ConvexReactClient, useConvexAuth, useQuery } from 'convex/react';
import type { FunctionReference, FunctionReturnType, OptionalRestArgs } from 'convex/server';

import { convexUrl } from './config';

/**
 * Il collegamento a Convex. `expectAuth` tiene ferme le query finché l'accesso
 * non è completato: nessuna richiesta parte senza sapere chi la fa.
 */
export const convex =
  convexUrl === undefined
    ? null
    : new ConvexReactClient(convexUrl, { expectAuth: true, unsavedChangesWarning: false });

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
