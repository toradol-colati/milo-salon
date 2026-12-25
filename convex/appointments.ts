import { v } from 'convex/values';

import { MINUTE_MS } from '../shared/time';
import type { Id } from './_generated/dataModel';
import { findOrCreateClient, phoneOwner } from './clients';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit } from './lib/audit';
import { announce } from './lib/notify';
import { assertSlotAvailable, isValidInstant, occupiesTime } from './lib/schedule';

function cleanNotes(input: string | undefined): string | undefined {
  const notes = (input ?? '').trim();
  if (notes.length > 500) {
    throw appError('INVALID', 'La nota è troppo lunga (massimo 500 caratteri).');
  }
  return notes === '' ? undefined : notes;
}

export const get = staffQuery({
  args: { id: v.id('appointments') },
  handler: async (ctx, args) => {
    const appointment = await ctx.db.get('appointments', args.id);
    if (appointment === null) return null;
    const [client, service] = await Promise.all([
      ctx.db.get('clients', appointment.clientId),
      ctx.db.get('services', appointment.serviceId),
    ]);
    if (client === null || service === null) return null;
    // Solo i campi che la scheda dell'appuntamento mostra.
    return {
      _id: appointment._id,
      start: appointment.start,
      end: appointment.end,
      status: appointment.status,
      notes: appointment.notes,
      source: appointment.source,
      serviceId: appointment.serviceId,
      client: {
        _id: client._id,
        name: client.name,
        phone: client.phone,
        noShowCount: client.noShowCount,
        /** Vero se l'app lo avvisa da sola dei cambiamenti. */
        hasAccount: client.userId !== undefined,
      },
      service: { _id: service._id, name: service.name },
    };
  },
});

/**
 * Inserimento di un appuntamento da parte di Milo (telefonata, cliente in negozio).
 * `force` scavalca orari di apertura e blocchi, mai un altro appuntamento.
 */
export const create = staffMutation({
  args: {
    clientId: v.optional(v.id('clients')),
    newClient: v.optional(
      v.object({
        name: v.string(),
        phone: v.optional(v.string()),
        phoneOwner: v.optional(phoneOwner),
      }),
    ),
    serviceId: v.id('services'),
    start: v.number(),
    notes: v.optional(v.string()),
    force: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if ((args.clientId === undefined) === (args.newClient === undefined)) {
      throw appError('INVALID', 'Scegli un cliente dalla rubrica oppure scrivine uno nuovo.');
    }
    if (!isValidInstant(args.start)) {
      throw appError('INVALID', 'Orario non valido.');
    }
    const notes = cleanNotes(args.notes);
    const service = await ctx.db.get('services', args.serviceId);
    if (service === null || !service.active) {
      throw appError('NOT_FOUND', 'Questo servizio non è più disponibile.');
    }
    const slot = { start: args.start, end: args.start + service.durationMinutes * MINUTE_MS };
    await assertSlotAvailable(ctx, slot, { force: args.force ?? false });

    let clientId: Id<'clients'>;
    if (args.clientId !== undefined) {
      if ((await ctx.db.get('clients', args.clientId)) === null) {
        throw appError('NOT_FOUND', 'Cliente non trovato.');
      }
      clientId = args.clientId;
    } else {
      const client = await findOrCreateClient(ctx, args.newClient!);
      clientId = client.id;
      if (client.created) {
        await recordAudit(ctx, ctx.staff.name, 'client.create', { clientId });
      }
    }

    const id = await ctx.db.insert('appointments', {
      clientId,
      serviceId: args.serviceId,
      start: slot.start,
      end: slot.end,
      status: 'confirmed',
      source: 'staff',
      notes,
    });
    await recordAudit(ctx, ctx.staff.name, 'appointment.create', {
      clientId,
      details: { start: slot.start, service: service.name },
    });
    await announce(ctx, await ctx.db.get('clients', clientId), id, 'shop');
    return id;
  },
});

/** Sposta un appuntamento a un altro orario, con la stessa durata. */
export const reschedule = staffMutation({
  args: {
    id: v.id('appointments'),
    start: v.number(),
    force: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const appointment = await ctx.db.get('appointments', args.id);
    if (appointment === null) {
      throw appError('NOT_FOUND', 'Appuntamento non trovato.');
    }
    if (appointment.status !== 'confirmed') {
      throw appError('INVALID', 'Si possono spostare solo gli appuntamenti confermati.');
    }
    if (!isValidInstant(args.start)) {
      throw appError('INVALID', 'Orario non valido.');
    }
    if (args.start === appointment.start) return null;
    const slot = { start: args.start, end: args.start + (appointment.end - appointment.start) };
    await assertSlotAvailable(ctx, slot, { force: args.force ?? false, excludeId: args.id });
    await ctx.db.patch('appointments', args.id, slot);
    await recordAudit(ctx, ctx.staff.name, 'appointment.move', {
      clientId: appointment.clientId,
      details: { from: appointment.start, to: slot.start },
    });
    await announce(ctx, await ctx.db.get('clients', appointment.clientId), args.id, 'shop');
    return null;
  },
});

/** Cambia servizio o nota. Se il nuovo servizio dura di più, non deve invadere l'appuntamento dopo. */
export const update = staffMutation({
  args: {
    id: v.id('appointments'),
    serviceId: v.optional(v.id('services')),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const appointment = await ctx.db.get('appointments', args.id);
    if (appointment === null) {
      throw appError('NOT_FOUND', 'Appuntamento non trovato.');
    }
    if (args.serviceId !== undefined && args.serviceId !== appointment.serviceId) {
      const service = await ctx.db.get('services', args.serviceId);
      if (service === null || !service.active) {
        throw appError('NOT_FOUND', 'Questo servizio non è più disponibile.');
      }
      const slot = {
        start: appointment.start,
        end: appointment.start + service.durationMinutes * MINUTE_MS,
      };
      // Milo ha già scelto questo orario: orari di apertura e blocchi non si ricontrollano.
      await assertSlotAvailable(ctx, slot, { force: true, excludeId: args.id });
      await ctx.db.patch('appointments', args.id, { serviceId: args.serviceId, end: slot.end });
      await recordAudit(ctx, ctx.staff.name, 'appointment.service', {
        clientId: appointment.clientId,
        details: { start: appointment.start, service: service.name },
      });
      await announce(ctx, await ctx.db.get('clients', appointment.clientId), args.id, 'shop');
    }
    if (args.notes !== undefined) {
      const notes = cleanNotes(args.notes);
      if (notes !== appointment.notes) {
        await ctx.db.patch('appointments', args.id, { notes });
        // Nel registro va il fatto, non il testo della nota.
        await recordAudit(ctx, ctx.staff.name, 'appointment.notes', {
          clientId: appointment.clientId,
          details: { start: appointment.start },
        });
      }
    }
    return null;
  },
});

/** Segna un appuntamento come fatto, non presentato, disdetto, oppure lo rimette in agenda. */
export const setStatus = staffMutation({
  args: {
    id: v.id('appointments'),
    status: v.union(
      v.literal('confirmed'),
      v.literal('completed'),
      v.literal('no_show'),
      v.literal('cancelled_by_shop'),
    ),
  },
  handler: async (ctx, args) => {
    const appointment = await ctx.db.get('appointments', args.id);
    if (appointment === null) {
      throw appError('NOT_FOUND', 'Appuntamento non trovato.');
    }
    if (appointment.status === args.status) return null;

    // Un appuntamento disdetto torna in agenda solo se il suo orario è ancora libero.
    if (!occupiesTime(appointment) && args.status !== 'cancelled_by_shop') {
      await assertSlotAvailable(ctx, appointment, { force: true, excludeId: args.id });
    }

    const noShowChange =
      (args.status === 'no_show' ? 1 : 0) - (appointment.status === 'no_show' ? 1 : 0);
    const client = await ctx.db.get('clients', appointment.clientId);
    if (noShowChange !== 0 && client !== null) {
      await ctx.db.patch('clients', client._id, {
        noShowCount: Math.max(0, client.noShowCount + noShowChange),
      });
    }
    await ctx.db.patch('appointments', args.id, { status: args.status });
    await recordAudit(ctx, ctx.staff.name, 'appointment.status', {
      clientId: appointment.clientId,
      details: { start: appointment.start, status: args.status },
    });
    await announce(ctx, client, args.id, 'shop');
    return null;
  },
});
