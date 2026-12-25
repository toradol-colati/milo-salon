import { v } from 'convex/values';

import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { appError, staffQuery } from './lib/access';
import { appointmentsInRange, blocksInRange, occupiesTime } from './lib/schedule';

const MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;

/**
 * Aggiunge cliente e servizio a ogni appuntamento, leggendo ogni documento una
 * volta sola. Restituisce solo i campi che le schermate mostrano.
 */
export async function withClientAndService(ctx: QueryCtx, appointments: Doc<'appointments'>[]) {
  const load = async <T extends string, D>(ids: T[], get: (id: T) => Promise<D>) => {
    const unique = [...new Set(ids)];
    const found = await Promise.all(unique.map(get));
    return new Map(unique.map((id, index) => [id, found[index]]));
  };
  const [clients, services] = await Promise.all([
    load(
      appointments.map((appointment) => appointment.clientId),
      (id) => ctx.db.get('clients', id),
    ),
    load(
      appointments.map((appointment) => appointment.serviceId),
      (id) => ctx.db.get('services', id),
    ),
  ]);
  return appointments.map((appointment) => {
    const client = clients.get(appointment.clientId);
    const service = services.get(appointment.serviceId);
    return {
      _id: appointment._id,
      start: appointment.start,
      end: appointment.end,
      status: appointment.status,
      clientName: client?.name ?? 'Cliente',
      clientPhone: client?.phone ?? '',
      clientNoShowCount: client?.noShowCount ?? 0,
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
      // Il telefono serve solo aprendo l'appuntamento: in agenda non viaggia.
      appointments: (await withClientAndService(ctx, appointments)).map(
        ({ clientPhone: _phone, ...appointment }) => appointment,
      ),
      blocks: blocks.map((block) => ({
        _id: block._id,
        start: block.start,
        end: block.end,
        allDay: block.allDay,
        reason: block.reason,
      })),
    };
  },
});
