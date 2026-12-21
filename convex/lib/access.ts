import { customCtx, customMutation, customQuery } from 'convex-helpers/server/customFunctions';
import { ConvexError } from 'convex/values';

import type { AppErrorCode, AppErrorData } from '../../shared/errors';
import { mutation, query, type MutationCtx, type QueryCtx } from '../_generated/server';

export function appError(code: AppErrorCode, message: string): ConvexError<AppErrorData> {
  return new ConvexError({ code, message });
}

/** Il profilo di chi sta chiamando, se lavora in negozio. Altrimenti `null`. */
export async function getStaff(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) return null;
  return await ctx.db
    .query('staff')
    .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
    .unique();
}

async function requireStaff(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    throw appError('UNAUTHENTICATED', 'Accedi per continuare.');
  }
  const staff = await getStaff(ctx);
  if (staff === null) {
    throw appError('FORBIDDEN', 'Questo account non può gestire l’agenda.');
  }
  return staff;
}

/**
 * Query e mutation riservate a chi lavora in negozio. Il controllo avviene sul
 * server a ogni chiamata: l'app non decide mai da sola chi è amministratore.
 */
export const staffQuery = customQuery(
  query,
  customCtx(async (ctx) => ({ staff: await requireStaff(ctx) })),
);

export const staffMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ staff: await requireStaff(ctx) })),
);
