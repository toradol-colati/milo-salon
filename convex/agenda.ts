import { v } from 'convex/values';

import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { appError, staffQuery } from './lib/access';
import { appointmentsInRange, blocksInRange, occupiesTime } from './lib/schedule';

const MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;

/** Aggiunge cliente e servizio a ogni appuntamento, leggendo ogni documento una volta sola. */
export async function withClientAndService(ctx: QueryCtx, appointments: Doc<'appointments'>[]) {
  const clients = new Map<Id<'clients'>, Doc<'clients'> | null>();
  const services = new Map<Id<'services'>, Doc<'services'> | null>();
  for (const appointment of appointments) {
    if (!clients.has(appointment.clientId)) {
      clients.set(appointment.clientId, await ctx.db.get('clients', appointment.clientId));
    }
    if (!services.has(appointment.serviceId)) {
      services.set(appointment.serviceId, await ctx.db.get('services', appointment.serviceId));
    }
  }
  return appointments.map((appointment) => {
    const client = clients.get(appointment.clientId);
    const service = services.get(appointment.serviceId);
    return {
      _id: appointment._id,
      start: appointment.start,
      end: appointment.end,
      status: appointment.status,
      source: appointment.source,
      notes: appointment.notes,
      clientId: appointment.clientId,
      clientName: client?.name ?? 'Cliente',
      clientPhone: client?.phone ?? '',
      clientNoShowCount: client?.noShowCount ?? 0,
      serviceId: appointment.serviceId,
      serviceName: service?.name ?? 'Servizio',
    };
  });
}

/**
 * Tutto quello che occupa l'agenda tra due istanti: appuntamenti non disdetti e blocchi.
 * È la query che tiene aggiornate in tempo reale le viste giorno e settimana.
 */
export const range = staffQuery({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, args) => {
    if (!(args.to > args.from) || args.to - args.from > MAX_RANGE_MS) {
      throw appError('INVALID', 'Intervallo di date non valido.');
    }
    const interval = { start: args.from, end: args.to };
    const appointments = (await appointmentsInRange(ctx, interval))
      .filter(occupiesTime)
      .sort((a, b) => a.start - b.start);
    const blocks = (await blocksInRange(ctx, interval)).sort((a, b) => a.start - b.start);
    return {
      appointments: await withClientAndService(ctx, appointments),
      blocks,
    };
  },
});
