import { overNoShowLimit } from '../../shared/booking';
import { RESTRICTION_KEEP_DAYS } from '../../shared/defaults';
import { components } from '../_generated/api';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { loadSettings } from '../settings';
import { emailKey } from '../signInGuard';
import { DAY_MS } from './limits';

export type AuthUser = {
  _id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: number;
};

/** L'utente di Better Auth, oppure `null`. Il gettone può portare un'email vecchia: questa è quella vera. */
export async function findAuthUser(
  ctx: QueryCtx | MutationCtx,
  userId: string,
): Promise<AuthUser | null> {
  return await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: 'user',
    where: [{ field: '_id', value: userId }],
  });
}

/** Cancella un account con tutto ciò che Better Auth conserva su di lui: collegamenti, password, verifica. */
export async function deleteAuthUser(ctx: MutationCtx, userId: string): Promise<void> {
  for (const model of ['session', 'account', 'twoFactor'] as const) {
    await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input: { model, where: [{ field: 'userId', value: userId }] },
      paginationOpts: { cursor: null, numItems: 500 },
    });
  }
  await ctx.runMutation(components.betterAuth.adapter.deleteOne, {
    input: { model: 'user', where: [{ field: '_id', value: userId }] },
  });
}

type Restriction = { bookingBlocked: boolean; noShowCount: number };

async function findRestriction(ctx: MutationCtx, email: string) {
  const key = await emailKey(email);
  const row = await ctx.db
    .query('restrictions')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();
  return { key, row };
}

/**
 * Da chiamare quando un cliente cancella il suo account. Annota l'impronta
 * dell'email solo se in quel momento poteva prenotare soltanto chiamando: di
 * tutti gli altri non resta nulla.
 */
export async function rememberRestriction(
  ctx: MutationCtx,
  client: { email?: string; bookingBlocked?: boolean; noShowCount: number },
): Promise<void> {
  if (client.email === undefined) return;
  const { noShowLimit } = await loadSettings(ctx);
  const bookingBlocked = client.bookingBlocked === true;
  if (!bookingBlocked && !overNoShowLimit(client.noShowCount, noShowLimit)) return;
  const { key, row } = await findRestriction(ctx, client.email);
  if (row !== null) await ctx.db.delete('restrictions', row._id);
  await ctx.db.insert('restrictions', {
    key,
    bookingBlocked,
    noShowCount: client.noShowCount,
    until: Date.now() + RESTRICTION_KEEP_DAYS * DAY_MS,
  });
}

/** Ciò che valeva per quell'email prima che cancellasse l'account. Passa sulla scheda nuova e qui si toglie. */
export async function takeRestriction(ctx: MutationCtx, email: string): Promise<Restriction | null> {
  const { row } = await findRestriction(ctx, email);
  if (row === null) return null;
  await ctx.db.delete('restrictions', row._id);
  return row.until > Date.now() ? row : null;
}
