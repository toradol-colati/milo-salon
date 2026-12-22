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
  const identity = await getCaller(ctx);
  if (identity === null) {
    throw appError('UNAUTHENTICATED', 'Accedi per continuare.');
  }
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
