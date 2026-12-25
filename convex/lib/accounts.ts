import { components } from '../_generated/api';
import type { MutationCtx, QueryCtx } from '../_generated/server';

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
