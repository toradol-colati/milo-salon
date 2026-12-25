import type { MutationCtx } from '../_generated/server';

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/**
 * Conta un'operazione e dice se è ancora permessa: al massimo `max` ogni
 * `windowMs`. Va chiamata nella mutation che fa l'operazione, o prima di
 * essa: le mutation sono transazioni, quindi richieste in parallelo non
 * superano il limite.
 *
 * Nella chiave non vanno indirizzi in chiaro: per le email si usa l'impronta
 * (`emailKey` in convex/signInGuard.ts).
 */
export async function hitLimit(
  ctx: MutationCtx,
  key: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  const now = Date.now();
  const row = await ctx.db
    .query('limits')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();
  if (row === null) {
    await ctx.db.insert('limits', { key, count: 1, since: now, until: now + windowMs });
    return true;
  }
  if (row.until <= now) {
    await ctx.db.patch('limits', row._id, { count: 1, since: now, until: now + windowMs });
    return true;
  }
  if (row.count >= max) return false;
  await ctx.db.patch('limits', row._id, { count: row.count + 1 });
  return true;
}
