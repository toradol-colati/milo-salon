import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';

import { AUDIT_RETENTION_DAYS } from '../shared/defaults';
import { internal } from './_generated/api';
import { internalMutation, type QueryCtx } from './_generated/server';
import { staffQuery } from './lib/access';
import { describeAudit, recordAudit } from './lib/audit';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PAGE = 100;

/** Il nome da mostrare per un cliente del registro: dalla scheda, dal cestino, o nessuno. */
async function clientName(ctx: QueryCtx, clientId: string): Promise<string> {
  const id = ctx.db.normalizeId('clients', clientId);
  const client = id === null ? null : await ctx.db.get('clients', id);
  if (client !== null) return client.name;
  const trashed = await ctx.db
    .query('trash')
    .withIndex('by_clientId', (q) => q.eq('clientId', clientId))
    .first();
  return trashed?.client.name ?? 'un cliente eliminato';
}

/** Il registro delle attività, dalla più recente, una pagina alla volta. */
export const list = staffQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query('auditLog')
      .order('desc')
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(args.paginationOpts.numItems, MAX_PAGE),
      });
    const names = new Map<string, string>();
    const page = [];
    for (const entry of result.page) {
      let client = '';
      if (entry.clientId !== undefined) {
        if (!names.has(entry.clientId)) {
          names.set(entry.clientId, await clientName(ctx, entry.clientId));
        }
        client = names.get(entry.clientId)!;
      }
      page.push({
        _id: entry._id,
        at: entry._creationTime,
        actor: entry.actor,
        text: describeAudit(entry.action, entry.details ?? {}, client),
      });
    }
    return { ...result, page };
  },
});

/**
 * Eventi dell'accesso (entrata, cambio password, verifica in due passaggi).
 * Li scrive `convex/auth.ts` dalle rotte di Better Auth, che non sono mutation.
 */
export const recordAuth = internalMutation({
  args: {
    userId: v.string(),
    action: v.union(
      v.literal('auth.sign_in'),
      v.literal('auth.password'),
      v.literal('auth.email'),
      v.literal('auth.two_factor_on'),
      v.literal('auth.two_factor_off'),
      v.literal('auth.sessions_revoked'),
    ),
  },
  handler: async (ctx, args) => {
    const staff = await ctx.db
      .query('staff')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique();
    // Un account che non lavora in negozio non vede nulla: non va nel registro.
    if (staff !== null) {
      await recordAudit(ctx, staff.name, args.action);
    }
    return null;
  },
});

/** Pulizia quotidiana: toglie le righe più vecchie di AUDIT_RETENTION_DAYS (convex/crons.ts). */
export const purge = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - AUDIT_RETENTION_DAYS * DAY_MS;
    const old = await ctx.db
      .query('auditLog')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', cutoff))
      .take(500);
    for (const entry of old) {
      await ctx.db.delete('auditLog', entry._id);
    }
    if (old.length === 500) {
      await ctx.scheduler.runAfter(0, internal.audit.purge, {});
    }
    return null;
  },
});
