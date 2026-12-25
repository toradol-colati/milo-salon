import { query } from './_generated/server';
import { findCustomer, findStaff, getCaller } from './lib/access';
import { findAuthUser } from './lib/accounts';

/**
 * Chi è collegato. Restituisce `null` invece di lanciare un errore quando la
 * sessione non c'è o è stata chiusa: l'app la tiene sempre aperta, e da quel
 * `null` capisce in tempo reale che questo dispositivo è stato scollegato.
 *
 * `role` decide quali schermate mostrare: `staff` l'agenda, `customer` la
 * parte dei clienti, `new` il profilo da completare. È solo un'indicazione per
 * l'app: a ogni chiamata il server ricontrolla da sé.
 */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getCaller(ctx);
    if (identity === null) return null;
    const [user, staff, client] = await Promise.all([
      findAuthUser(ctx, identity.subject),
      findStaff(ctx, identity),
      findCustomer(ctx, identity.subject),
    ]);
    return {
      name: staff?.name ?? client?.name ?? user?.name ?? identity.name ?? '',
      email: user?.email ?? identity.email ?? '',
      role: staff !== null ? ('staff' as const) : client !== null ? ('customer' as const) : ('new' as const),
    };
  },
});
