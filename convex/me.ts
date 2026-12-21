import { query } from './_generated/server';
import { getStaff } from './lib/access';

/**
 * Chi è collegato. Restituisce `null` invece di lanciare un errore, perché
 * l'app la interroga anche nell'istante in cui l'utente esce.
 */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) return null;
    const staff = await getStaff(ctx);
    return {
      name: staff?.name ?? identity.name ?? '',
      email: identity.email ?? '',
      isStaff: staff !== null,
    };
  },
});
