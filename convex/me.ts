import { query } from './_generated/server';
import { findStaff, getCaller } from './lib/access';

/**
 * Chi è collegato. Restituisce `null` invece di lanciare un errore quando la
 * sessione non c'è o è stata chiusa: l'app la tiene sempre aperta, e da quel
 * `null` capisce in tempo reale che questo dispositivo è stato scollegato.
 */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getCaller(ctx);
    if (identity === null) return null;
    const staff = await findStaff(ctx, identity);
    return {
      name: staff?.name ?? identity.name ?? '',
      email: identity.email ?? '',
      isStaff: staff !== null,
    };
  },
});
