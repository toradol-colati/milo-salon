import { v } from 'convex/values';

import { TRASH_DAYS } from '../shared/defaults';
import { formatPhone } from '../shared/phone';
import { overlaps } from '../shared/slots';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { internalMutation, type MutationCtx } from './_generated/server';
import { buildSearchText, findClientByPhone, repointAudit } from './clients';
import { appError, staffMutation, staffQuery } from './lib/access';
import { deleteAuthUser } from './lib/accounts';
import { recordAudit, SYSTEM_ACTOR } from './lib/audit';
import { announce } from './lib/notify';
import { appointmentsInRange, occupiesTime } from './lib/schedule';

/** Quante schede mostra il cestino: ognuna porta con sé tutto il suo storico. */
const MAX_LIST = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Le schede nel cestino, dall'ultima eliminata. */
export const list = staffQuery({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db.query('trash').withIndex('by_deletedAt').order('desc').take(MAX_LIST);
    return items.map((item) => ({
      _id: item._id,
      name: item.client.name,
      phone: item.client.phone,
      appointments: item.appointments.length,
      deletedAt: item.deletedAt,
      expiresAt: item.deletedAt + TRASH_DAYS * DAY_MS,
    }));
  },
});

/**
 * Riporta in rubrica una scheda con il suo storico. Un appuntamento futuro
 * il cui orario nel frattempo è stato dato a qualcun altro torna come
 * disdetto: `cancelled` dice quanti sono.
 */
export const restore = staffMutation({
  args: { id: v.id('trash') },
  handler: async (ctx, args) => {
    const item = await ctx.db.get('trash', args.id);
    if (item === null) {
      throw appError('NOT_FOUND', 'Questa scheda non è più nel cestino.');
    }
    const sameNumber = await findClientByPhone(ctx, item.client.phone);
    // Chi ha un account può avere lo stesso numero di un'altra scheda: si uniscono dopo.
    if (sameNumber !== null && item.client.userId === undefined) {
      throw appError(
        'INVALID',
        `Il numero ${formatPhone(item.client.phone)} adesso è di ${sameNumber.name}: togli il numero da quella scheda, poi riprova.`,
      );
    }
    const clientId = await ctx.db.insert('clients', {
      ...item.client,
      searchText: buildSearchText(item.client.name, item.client.phone),
    });

    const now = Date.now();
    const client = await ctx.db.get('clients', clientId);
    let cancelled = 0;
    for (const appointment of item.appointments) {
      let status = appointment.status;
      if (status === 'confirmed' && appointment.end > now) {
        const taken = (await appointmentsInRange(ctx, appointment)).some(
          (other) => occupiesTime(other) && overlaps(appointment, other),
        );
        if (taken) {
          status = 'cancelled_by_shop';
          cancelled += 1;
        }
      }
      const id = await ctx.db.insert('appointments', { ...appointment, clientId, status });
      if (status !== appointment.status && client?.userId !== undefined) {
        // Il cliente lo sapeva confermato: va avvisato che non lo è più.
        const { start, end } = appointment;
        await ctx.db.patch('appointments', id, { told: { status: 'confirmed', start, end, at: now } });
        await announce(ctx, client, id, 'shop');
      }
    }

    // Le righe del registro che parlavano della vecchia scheda ora indicano la nuova.
    await repointAudit(ctx, item.clientId, clientId);
    await ctx.db.delete('trash', args.id);
    await recordAudit(ctx, ctx.staff.name, 'client.restore', { clientId, details: { cancelled } });
    return { clientId, cancelled };
  },
});

/** Cancella una scheda del cestino, e con lei l'account del cliente se ne aveva uno. */
async function eraseItem(
  ctx: MutationCtx,
  item: Doc<'trash'>,
  actor: string,
  automatic: boolean,
) {
  if (item.client.userId !== undefined) {
    await deleteAuthUser(ctx, item.client.userId);
  }
  await ctx.db.delete('trash', item._id);
  await recordAudit(ctx, actor, 'client.erase', {
    clientId: item.clientId,
    details: { automatic },
  });
}

/** Cancella per sempre una scheda del cestino, senza aspettare la scadenza. */
export const erase = staffMutation({
  args: { id: v.id('trash') },
  handler: async (ctx, args) => {
    const item = await ctx.db.get('trash', args.id);
    if (item !== null) {
      await eraseItem(ctx, item, ctx.staff.name, false);
    }
    return null;
  },
});

/** Pulizia quotidiana: cancella per sempre le schede nel cestino da più di TRASH_DAYS giorni (convex/crons.ts). */
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - TRASH_DAYS * DAY_MS;
    // Poche alla volta: una scheda del cestino può portarsi dietro anni di appuntamenti.
    const expired = await ctx.db
      .query('trash')
      .withIndex('by_deletedAt', (q) => q.lt('deletedAt', cutoff))
      .take(20);
    for (const item of expired) {
      await eraseItem(ctx, item, SYSTEM_ACTOR, true);
    }
    if (expired.length === 20) {
      await ctx.scheduler.runAfter(0, internal.trash.purgeExpired, {});
    }
    return null;
  },
});
