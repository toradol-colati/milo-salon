/**
 * Sospende l'accesso con un indirizzo email dopo troppe password sbagliate.
 *
 * Better Auth frena i tentativi per indirizzo IP, ma l'IP lo legge da
 * un'intestazione che chi chiama può scrivere a piacere: da solo non basta.
 * Questo conteggio è per account e non si aggira cambiando rete.
 *
 * Vale per qualunque indirizzo, esistente o no: così la sospensione non rivela
 * se un'email è registrata. Dell'indirizzo si conserva solo l'impronta.
 */
import { v } from 'convex/values';

import { components, internal } from './_generated/api';
import { internalMutation, type MutationCtx } from './_generated/server';
import { recordAudit, SYSTEM_ACTOR } from './lib/audit';

/** Quante password si possono provare di seguito prima della sospensione. */
export const MAX_ATTEMPTS = 5;
/** Tempo in cui si contano i tentativi, e durata della sospensione. */
export const LOCK_MS = 15 * 60 * 1000;
/** Dopo quanto una riga senza più tentativi viene cancellata. */
const KEEP_MS = 24 * 60 * 60 * 1000;

/** L'impronta di un'email: SHA-256 dell'indirizzo in minuscolo, in esadecimale. */
export async function emailKey(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function findRow(ctx: MutationCtx, key: string) {
  return await ctx.db
    .query('signInFailures')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();
}

/**
 * Prenota un tentativo prima che la password venga controllata. Contare qui,
 * in una transazione, e non a controllo fatto impedisce di provare molte
 * password insieme con richieste parallele.
 */
export const attempt = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const row = await findRow(ctx, args.key);
    if (row === null) {
      await ctx.db.insert('signInFailures', { key: args.key, count: 1, since: now, updatedAt: now });
      return { allowed: true as const };
    }
    if (row.lockedUntil !== undefined && row.lockedUntil > now) {
      return { allowed: false as const, retryAfterMs: row.lockedUntil - now };
    }
    // Finestra scaduta o sospensione finita: si riparte da capo.
    const fresh = row.lockedUntil !== undefined || now - row.since >= LOCK_MS;
    const count = fresh ? 1 : row.count + 1;
    await ctx.db.patch('signInFailures', row._id, {
      count,
      since: fresh ? now : row.since,
      // L'ultimo tentativo concesso parte già con la sospensione: se la
      // password è giusta `succeeded` la toglie, altrimenti resta.
      lockedUntil: count >= MAX_ATTEMPTS ? now + LOCK_MS : undefined,
      notified: undefined,
      updatedAt: now,
    });
    return { allowed: true as const };
  },
});

/** La password era giusta: il conteggio si azzera. */
export const succeeded = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const row = await findRow(ctx, args.key);
    if (row !== null) await ctx.db.delete('signInFailures', row._id);
    return null;
  },
});

/** La password era sbagliata: se con questo errore è scattata la sospensione, la si annota nel registro. */
export const failed = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const row = await findRow(ctx, args.key);
    if (row === null || row.lockedUntil === undefined || row.notified === true) return null;
    await ctx.db.patch('signInFailures', row._id, { notified: true });
    // In un secondo momento: la risposta a chi sta provando non deve durare
    // di più quando l'indirizzo è quello di un account vero.
    await ctx.scheduler.runAfter(0, internal.signInGuard.reportLock, { key: args.key });
    return null;
  },
});

/** Scrive nel registro la sospensione, solo se l'indirizzo è di qualcuno che lavora in negozio. */
export const reportLock = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const staff = await ctx.db.query('staff').take(50);
    for (const member of staff) {
      const user: { email?: string } | null = await ctx.runQuery(
        components.betterAuth.adapter.findOne,
        { model: 'user', where: [{ field: '_id', value: member.userId }] },
      );
      if (user?.email && (await emailKey(user.email)) === args.key) {
        await recordAudit(ctx, SYSTEM_ACTOR, 'auth.locked', { details: { account: member.name } });
        return null;
      }
    }
    return null;
  },
});

/** Toglie la sospensione a un indirizzo. La usa `setup:setPassword`. */
export const unlock = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const row = await findRow(ctx, await emailKey(args.email));
    if (row !== null) await ctx.db.delete('signInFailures', row._id);
    return null;
  },
});

/** Pulizia quotidiana delle righe vecchie (convex/crons.ts). */
export const purge = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - KEEP_MS;
    const old = await ctx.db
      .query('signInFailures')
      .withIndex('by_updatedAt', (q) => q.lt('updatedAt', cutoff))
      .take(500);
    for (const row of old) {
      await ctx.db.delete('signInFailures', row._id);
    }
    if (old.length === 500) {
      await ctx.scheduler.runAfter(0, internal.signInGuard.purge, {});
    }
    return null;
  },
});
