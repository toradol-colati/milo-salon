import { v } from 'convex/values';

import { overlaps } from '../shared/slots';
import { withClientAndService } from './agenda';
import { appError, staffMutation, staffQuery } from './lib/access';
import { appointmentsInRange, isValidInstant, MAX_BLOCK_MS } from './lib/schedule';

/** I blocchi che non sono ancora finiti all'istante `from`, dal più vicino. */
export const list = staffQuery({
  args: { from: v.number() },
  handler: async (ctx, args) => {
    const blocks = await ctx.db
      .query('blocks')
      .withIndex('by_end', (q) => q.gt('end', args.from))
      .take(200);
    return blocks.sort((a, b) => a.start - b.start);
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
          cancelled += 1;
        }
      }
    }
    const blockId = await ctx.db.insert('blocks', {
      start: args.start,
      end: args.end,
      allDay: args.allDay,
      reason: reason === '' ? undefined : reason,
    });
    return { blockId, cancelled };
  },
});

export const remove = staffMutation({
  args: { id: v.id('blocks') },
  handler: async (ctx, args) => {
    if ((await ctx.db.get('blocks', args.id)) !== null) {
      await ctx.db.delete('blocks', args.id);
    }
    return null;
  },
});
