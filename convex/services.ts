import { v } from 'convex/values';

import { MAX_APPOINTMENT_MINUTES } from '../shared/defaults';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit } from './lib/audit';

export const MAX_SERVICES = 50;

function cleanName(input: string): string {
  const name = input.trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > 40) {
    throw appError('INVALID', 'Il nome del servizio deve avere tra 1 e 40 caratteri.');
  }
  return name;
}

function assertDuration(minutes: number) {
  if (
    !Number.isInteger(minutes) ||
    minutes < 5 ||
    minutes > MAX_APPOINTMENT_MINUTES ||
    minutes % 5 !== 0
  ) {
    throw appError('INVALID', 'La durata va da 5 minuti a 8 ore, a passi di 5 minuti.');
  }
}

function assertPrice(priceCents: number) {
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 100_000) {
    throw appError('INVALID', 'Il prezzo non sembra valido.');
  }
}

export const list = staffQuery({
  args: { includeInactive: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const services = await ctx.db.query('services').take(MAX_SERVICES);
    return services
      .filter((service) => args.includeInactive || service.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((service) => ({
        _id: service._id,
        name: service.name,
        durationMinutes: service.durationMinutes,
        priceCents: service.priceCents,
        active: service.active,
      }));
  },
});

export const create = staffMutation({
  args: {
    name: v.string(),
    durationMinutes: v.number(),
    priceCents: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const name = cleanName(args.name);
    assertDuration(args.durationMinutes);
    if (args.priceCents !== undefined) assertPrice(args.priceCents);
    const existing = await ctx.db.query('services').take(MAX_SERVICES);
    if (existing.length >= MAX_SERVICES) {
      throw appError('INVALID', `Si possono avere al massimo ${MAX_SERVICES} servizi.`);
    }
    const sortOrder = existing.reduce((max, service) => Math.max(max, service.sortOrder), 0) + 1;
    const id = await ctx.db.insert('services', {
      name,
      durationMinutes: args.durationMinutes,
      priceCents: args.priceCents,
      active: true,
      sortOrder,
    });
    await recordAudit(ctx, ctx.staff.name, 'service.create', { details: { name } });
    return id;
  },
});

export const update = staffMutation({
  args: {
    id: v.id('services'),
    name: v.optional(v.string()),
    durationMinutes: v.optional(v.number()),
    /** `null` toglie il prezzo. */
    priceCents: v.optional(v.union(v.number(), v.null())),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const service = await ctx.db.get('services', args.id);
    if (service === null) {
      throw appError('NOT_FOUND', 'Servizio non trovato.');
    }
    const changed: string[] = [];
    let name = service.name;
    if (args.name !== undefined) {
      name = cleanName(args.name);
      if (name !== service.name) {
        await ctx.db.patch('services', args.id, { name });
        changed.push('nome');
      }
    }
    if (args.durationMinutes !== undefined && args.durationMinutes !== service.durationMinutes) {
      // Vale per i prossimi appuntamenti: quelli già presi tengono la loro durata.
      assertDuration(args.durationMinutes);
      await ctx.db.patch('services', args.id, { durationMinutes: args.durationMinutes });
      changed.push('durata');
    }
    if (args.priceCents !== undefined && (args.priceCents ?? undefined) !== service.priceCents) {
      if (args.priceCents !== null) assertPrice(args.priceCents);
      await ctx.db.patch('services', args.id, { priceCents: args.priceCents ?? undefined });
      changed.push('prezzo');
    }
    if (args.active !== undefined && args.active !== service.active) {
      await ctx.db.patch('services', args.id, { active: args.active });
      changed.push(args.active ? 'riattivato' : 'disattivato');
    }
    if (changed.length > 0) {
      await recordAudit(ctx, ctx.staff.name, 'service.update', {
        details: { name, fields: changed.join(', ') },
      });
    }
    return null;
  },
});
