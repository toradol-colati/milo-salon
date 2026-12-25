import { customCtx, customMutation, customQuery } from 'convex-helpers/server/customFunctions';
import type { UserIdentity } from 'convex/server';
import { ConvexError } from 'convex/values';

import type { AppErrorCode, AppErrorData } from '../../shared/errors';
import { components } from '../_generated/api';
import { mutation, query, type MutationCtx, type QueryCtx } from '../_generated/server';

export function appError(code: AppErrorCode, message: string): ConvexError<AppErrorData> {
  return new ConvexError({ code, message });
}

/**
 * Chi sta chiamando, solo se la sua sessione è ancora aperta. Altrimenti `null`.
 *
 * Il gettone che Convex riceve resta valido un quarto d'ora anche dopo che la
 * sessione è stata chiusa (uscita, «Scollega gli altri dispositivi», password
 * reimpostata). Senza guardare la sessione, un telefono rubato continuerebbe
 * a leggere e scrivere fino alla scadenza del gettone. Leggerla qui fa anche
 * ripartire le query aperte nel momento in cui viene chiusa: l'altro
 * dispositivo se ne accorge subito, non alla prossima richiesta.
 */
export async function getCaller(ctx: QueryCtx | MutationCtx): Promise<UserIdentity | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null || typeof identity.sessionId !== 'string') return null;
  const session: unknown = await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: 'session',
    where: [{ field: '_id', value: identity.sessionId }],
  });
  return session === null ? null : identity;
}

/** Il profilo con cui quell'account lavora in negozio, oppure `null`. */
export async function findStaff(ctx: QueryCtx | MutationCtx, identity: UserIdentity) {
  return await ctx.db
    .query('staff')
    .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
    .unique();
}

async function requireStaff(ctx: QueryCtx | MutationCtx) {
  const identity = await requireCaller(ctx);
  const staff = await findStaff(ctx, identity);
  if (staff === null) {
    throw appError('FORBIDDEN', 'Questo account non può gestire l’agenda.');
  }
  return staff;
}

/**
 * Query e mutation riservate a chi lavora in negozio. Il controllo avviene sul
 * server a ogni chiamata, sessione compresa: l'app non decide mai da sola chi
 * è amministratore.
 */
export const staffQuery = customQuery(
  query,
  customCtx(async (ctx) => ({ staff: await requireStaff(ctx) })),
);

export const staffMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ staff: await requireStaff(ctx) })),
);

/** La scheda del cliente a cui appartiene quell'account, oppure `null`. */
export async function findCustomer(ctx: QueryCtx | MutationCtx, userId: string) {
  return await ctx.db
    .query('clients')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique();
}

async function requireCaller(ctx: QueryCtx | MutationCtx) {
  const identity = await getCaller(ctx);
  if (identity === null) {
    throw appError('UNAUTHENTICATED', 'Accedi per continuare.');
  }
  return identity;
}

async function requireCustomer(ctx: QueryCtx | MutationCtx) {
  const identity = await requireCaller(ctx);
  const client = await findCustomer(ctx, identity.subject);
  if (client === null) {
    throw appError('FORBIDDEN', 'Questo account non ha ancora un profilo cliente.');
  }
  return client;
}

/**
 * Query e mutation dei clienti. `ctx.client` è la scheda di chi chiama, trovata
 * dalla sessione: le funzioni leggono e scrivono solo a partire da lì, e
 * nessuna accetta l'identificativo di un cliente come argomento.
 */
export const customerQuery = customQuery(
  query,
  customCtx(async (ctx) => ({ client: await requireCustomer(ctx) })),
);

export const customerMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ client: await requireCustomer(ctx) })),
);

/** Per chi è collegato ma non ha ancora un profilo: serve solo a crearlo. */
export const accountMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ identity: await requireCaller(ctx) })),
);

/**
 * Query aperta a tutti, anche a chi non ha un account. È un nome diverso da
 * `query` perché si veda che è una scelta: può restituire solo ciò che il
 * negozio mostrerebbe in vetrina.
 */
export const publicQuery = query;
