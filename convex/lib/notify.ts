import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

/**
 * Quanto aspetta l'email dopo una modifica fatta dal negozio: il tempo di
 * toccare «Annulla», o di correggere un orario scelto male.
 */
const SHOP_DELAY_MS = 60_000;

/**
 * Fa sapere al cliente com'è adesso il suo appuntamento. Che cosa scrivere lo
 * decide `emails:announce` al momento di spedire, confrontando l'appuntamento
 * con l'ultima cosa detta al cliente: se nel frattempo tutto è tornato come
 * prima non parte nulla, e chiamarla due volte non manda due email.
 */
export async function announce(
  ctx: MutationCtx,
  client: Doc<'clients'> | null,
  id: Id<'appointments'>,
  by: 'shop' | 'customer',
): Promise<void> {
  // Chi non ha un account non ha chiesto email: lo avvisa Milo, come sempre.
  if (client?.userId === undefined) return;
  await ctx.scheduler.runAfter(by === 'shop' ? SHOP_DELAY_MS : 0, internal.emails.announce, { id });
}
