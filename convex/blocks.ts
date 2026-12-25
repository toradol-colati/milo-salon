import { v } from 'convex/values';

import { overlaps } from '../shared/slots';
import { withClientAndService } from './agenda';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit } from './lib/audit';
import { announce } from './lib/notify';
import { appointmentsInRange, blocksInRange, isValidInstant, MAX_BLOCK_MS, MAX_TIMED_BLOCK_MS } from './lib/schedule';

/** I blocchi che non sono ancora finiti all'istante `from`, dal più vicino. */
export const list = staffQuery({
  args: { from: v.number() },
  handler: async (ctx, args) => {
    const blocks = await ctx.db
      .query('blocks')
      .withIndex('by_end', (q) => q.gt('end', args.from))
      .take(200);
    return blocks
      .sort((a, b) => a.start - b.start)
      .map((block) => ({
        _id: block._id,
        start: block.start,
        end: block.end,
        allDay: block.allDay,
        reason: block.reason,
      }));
  },
});

/** Gli appuntamenti confermati che un blocco in quell'intervallo andrebbe a coprire. */
export const affected = staffQuery({
  args: { start: v.number(), end: v.number() },
  handler: async (ctx, args) => {
    if (!(args.end > args.start) || args.end - args.start > MAX_BLOCK_MS) {
      return [];
    }
    const appointments = (await appointmentsInRange(ctx, args))
      .filter((appointment) => appointment.status === 'confirmed' && overlaps(args, appointment))
      .sort((a, b) => a.start - b.start);
    return await withClientAndService(ctx, appointments);
  },
});

export const create = staffMutation({
  args: {
    start: v.number(),
    end: v.number(),
    allDay: v.boolean(),
    reason: v.optional(v.string()),
    /** Vero per disdire gli appuntamenti confermati che cadono nel blocco. */
    cancelAppointments: v.boolean(),
  },
  handler: async (ctx, args) => {
    if (!isValidInstant(args.start) || !isValidInstant(args.end)) {
      throw appError('INVALID', 'Orario non valido.');
    }
    if (args.end <= args.start) {
      throw appError('INVALID', 'La fine del blocco deve venire dopo l’inizio.');
    }
    if (args.end - args.start > MAX_BLOCK_MS) {
      throw appError('INVALID', 'Un blocco può durare al massimo un anno.');
    }
    if (!args.allDay && args.end - args.start > MAX_TIMED_BLOCK_MS) {
      throw appError('INVALID', 'Per più di un giorno scegli una chiusura a giornate intere.');
    }
    const reason = (args.reason ?? '').trim();
    if (reason.length > 80) {
      throw appError('INVALID', 'Il motivo è troppo lungo (massimo 80 caratteri).');
    }

    const interval = { start: args.start, end: args.end };
    let cancelled = 0;
    if (args.cancelAppointments) {
      const appointments = await appointmentsInRange(ctx, interval);
      for (const appointment of appointments) {
        if (appointment.status === 'confirmed' && overlaps(interval, appointment)) {
          await ctx.db.patch('appointments', appointment._id, { status: 'cancelled_by_shop' });
          await announce(
            ctx,
            await ctx.db.get('clients', appointment.clientId),
            appointment._id,
            'shop',
          );
          cancelled += 1;
        }
      }
    }
    // Lo stesso periodo bloccato due volte (un salvataggio ripetuto) resta un blocco solo.
    const same = (await blocksInRange(ctx, interval)).find(
      (block) => block.start === args.start && block.end === args.end,
    );
    const blockId =
      same?._id ??
      (await ctx.db.insert('blocks', {
        start: args.start,
        end: args.end,
        allDay: args.allDay,
        reason: reason === '' ? undefined : reason,
      }));
    if (same === undefined || cancelled > 0) {
      // Il motivo è testo libero e non va nel registro.
      await recordAudit(ctx, ctx.staff.name, 'block.create', {
        details: { start: args.start, end: args.end, allDay: args.allDay, cancelled },
      });
    }
    return { blockId, cancelled };
  },
});

export const remove = staffMutation({
  args: { id: v.id('blocks') },
  handler: async (ctx, args) => {
    const block = await ctx.db.get('blocks', args.id);
    if (block !== null) {
      await ctx.db.delete('blocks', args.id);
      await recordAudit(ctx, ctx.staff.name, 'block.remove', {
        details: { start: block.start, end: block.end, allDay: block.allDay },
      });
    }
    return null;
  },
});
