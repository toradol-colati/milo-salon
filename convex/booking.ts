/**
 * La prenotazione dei clienti. La vetrina (`shop`, `slots`) è aperta a tutti:
 * mostra servizi, orari di apertura e ore libere, mai chi occupa le altre.
 * Prenotare, spostare e disdire chiede un account, e il server ricontrolla
 * ogni regola: quelle che mostra l'app servono solo a spiegare prima.
 */
import { v } from 'convex/values';

import { canStillChange, earliestStart, lastBookableDay, overNoShowLimit } from '../shared/booking';
import { formatDuration } from '../shared/format';
import { dateKeyOf, MINUTE_MS } from '../shared/time';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { appError, customerMutation, customerQuery, publicQuery } from './lib/access';
import { CUSTOMER_ACTOR, recordAudit } from './lib/audit';
import { freeStarts } from './lib/availability';
import { emailReady } from './lib/email';
import { DAY_MS, hitLimit } from './lib/limits';
import { announce } from './lib/notify';
import { isValidInstant } from './lib/schedule';
import { MAX_SERVICES } from './services';
import { loadSettings, type Settings } from './settings';

/** Prenotazioni e spostamenti che un cliente può fare in un giorno. */
const BOOKINGS_PER_DAY = 10;

/** La vetrina: chi siamo, cosa facciamo, quando siamo aperti, come si prenota. */
export const shop = publicQuery({
  args: {},
  handler: async (ctx) => {
    const [settings, services] = await Promise.all([
      loadSettings(ctx),
      ctx.db.query('services').take(MAX_SERVICES),
    ]);
    return {
      open: settings.bookingEnabled === true,
      /** Falso finché manca il servizio email: senza, i codici non partono. */
      canEmail: emailReady(),
      shopName: settings.shopName,
      address: settings.address,
      phone: settings.phone,
      weeklyHours: settings.weeklyHours,
      minAdvanceMinutes: settings.minAdvanceMinutes,
      cancellationNoticeMinutes: settings.cancellationNoticeMinutes,
      bookingHorizonDays: settings.bookingHorizonDays,
      maxFutureBookings: settings.maxFutureBookingsPerClient,
      legalName: settings.legalName,
      vatNumber: settings.vatNumber,
      privacyEmail: settings.privacyEmail,
      retentionMonths: settings.retentionMonths,
      services: services
        .filter((service) => service.active)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map(({ _id, name, durationMinutes, priceCents }) => ({
          _id,
          name,
          durationMinutes,
          priceCents,
        })),
    };
  },
});

/** Gli orari liberi per un servizio. Con le prenotazioni chiuse non ne mostra. */
export const slots = publicQuery({
  args: { serviceId: v.id('services'), from: v.string(), days: v.number() },
  handler: async (ctx, args) => {
    const [settings, service] = await Promise.all([
      loadSettings(ctx),
      ctx.db.get('services', args.serviceId),
    ]);
    if (settings.bookingEnabled !== true || service === null || !service.active) return [];
    return await freeStarts(ctx, {
      from: args.from,
      days: args.days,
      durationMinutes: service.durationMinutes,
      settings,
    });
  },
});

/** Un suo appuntamento. Quello di un altro è come se non esistesse. */
async function findOwn(
  ctx: (QueryCtx | MutationCtx) & { client: Doc<'clients'> },
  id: Id<'appointments'>,
) {
  const appointment = await ctx.db.get('appointments', id);
  return appointment?.clientId === ctx.client._id ? appointment : null;
}

export const get = customerQuery({
  args: { id: v.id('appointments') },
  handler: async (ctx, args) => {
    const appointment = await findOwn(ctx, args.id);
    if (appointment === null) return null;
    const service = await ctx.db.get('services', appointment.serviceId);
    return {
      _id: appointment._id,
      start: appointment.start,
      end: appointment.end,
      status: appointment.status,
      serviceId: appointment.serviceId,
      serviceName: service?.name ?? 'Servizio',
      bookable: service?.active === true,
    };
  },
});

/** Gli orari in cui può spostare quell'appuntamento, con la durata che ha già. */
export const slotsForMove = customerQuery({
  args: { id: v.id('appointments'), from: v.string(), days: v.number() },
  handler: async (ctx, args) => {
    const appointment = await findOwn(ctx, args.id);
    if (appointment === null || appointment.status !== 'confirmed') return [];
    return await freeStarts(ctx, {
      from: args.from,
      days: args.days,
      durationMinutes: (appointment.end - appointment.start) / MINUTE_MS,
      settings: await loadSettings(ctx),
      excludeId: appointment._id,
    });
  },
});

type BookingCtx = MutationCtx & { client: Doc<'clients'> };

function assertCanBook(ctx: BookingCtx, settings: Settings) {
  if (settings.bookingEnabled !== true) {
    throw appError('CALL_SHOP', 'In questo momento le prenotazioni dall’app sono chiuse: chiama il negozio.');
  }
  if (
    ctx.client.bookingBlocked === true ||
    overNoShowLimit(ctx.client.noShowCount, settings.noShowLimit)
  ) {
    throw appError('CALL_SHOP', 'Per prenotare chiama il negozio.');
  }
}

async function countOperation(ctx: BookingCtx) {
  if (!(await hitLimit(ctx, `booking:${ctx.client._id}`, BOOKINGS_PER_DAY, DAY_MS))) {
    throw appError('TOO_MANY', 'Hai cambiato appuntamenti molte volte oggi. Per altro chiama il negozio.');
  }
}

/** L'orario dev'essere uno di quelli che l'app propone: stessi conti, rifatti adesso. */
async function assertFree(
  ctx: BookingCtx,
  settings: Settings,
  start: number,
  durationMinutes: number,
  excludeId?: Id<'appointments'>,
) {
  if (!isValidInstant(start)) {
    throw appError('INVALID', 'Orario non valido.');
  }
  const now = Date.now();
  if (start < earliestStart(now, settings)) {
    throw appError(
      'INVALID',
      settings.minAdvanceMinutes > 0
        ? `Si prenota almeno ${formatDuration(settings.minAdvanceMinutes)} prima. Per un posto subito chiama il negozio.`
        : 'Questo orario è già passato.',
    );
  }
  const dateKey = dateKeyOf(start);
  if (dateKey > lastBookableDay(now, settings)) {
    throw appError('INVALID', 'Questo giorno non si può ancora prenotare.');
  }
  const [day] = await freeStarts(ctx, {
    from: dateKey,
    days: 1,
    durationMinutes,
    settings,
    excludeId,
  });
  if (!day.starts.includes(start)) {
    // Mai il motivo: potrebbe dire qualcosa di un altro cliente o di Milo.
    throw appError('OVERLAP', 'Questo orario non è più libero. Scegline un altro.');
  }
}

/**
 * Le mutation di Convex sono transazioni: di due clienti che toccano lo stesso
 * orario insieme, uno prenota e l'altro riceve «non è più libero».
 */
export const create = customerMutation({
  args: { serviceId: v.id('services'), start: v.number() },
  handler: async (ctx, args) => {
    const settings = await loadSettings(ctx);
    assertCanBook(ctx, settings);
    const service = await ctx.db.get('services', args.serviceId);
    if (service === null || !service.active) {
      throw appError('NOT_FOUND', 'Questo servizio non è più disponibile.');
    }
    const future = (
      await ctx.db
        .query('appointments')
        .withIndex('by_client_start', (q) =>
          q.eq('clientId', ctx.client._id).gt('start', Date.now()),
        )
        .take(200)
    ).filter((appointment) => appointment.status === 'confirmed');
    // Un doppio tocco, o una risposta persa per strada: l'appuntamento c'è già.
    const same = future.find(
      (appointment) => appointment.start === args.start && appointment.serviceId === args.serviceId,
    );
    if (same !== undefined) return same._id;
    const max = settings.maxFutureBookingsPerClient;
    if (future.length >= max) {
      throw appError(
        'INVALID',
        max === 1
          ? 'Hai già un appuntamento in programma: spostalo o disdicilo, oppure chiama il negozio.'
          : `Hai già ${future.length} appuntamenti in programma, il massimo. Spostane uno o chiama il negozio.`,
      );
    }
    await assertFree(ctx, settings, args.start, service.durationMinutes);
    await countOperation(ctx);

    const id = await ctx.db.insert('appointments', {
      clientId: ctx.client._id,
      serviceId: args.serviceId,
      start: args.start,
      end: args.start + service.durationMinutes * MINUTE_MS,
      status: 'confirmed',
      source: 'app',
    });
    await recordAudit(ctx, CUSTOMER_ACTOR, 'appointment.create', {
      clientId: ctx.client._id,
      details: { start: args.start, service: service.name },
    });
    await announce(ctx, ctx.client, id, 'customer');
    return id;
  },
});

async function findChangeable(ctx: BookingCtx, settings: Settings, id: Id<'appointments'>) {
  const appointment = await findOwn(ctx, id);
  if (appointment === null) {
    throw appError('NOT_FOUND', 'Appuntamento non trovato.');
  }
  if (appointment.status !== 'confirmed') {
    throw appError('INVALID', 'Questo appuntamento non è più in programma.');
  }
  if (!canStillChange(appointment.start, Date.now(), settings)) {
    throw appError('CALL_SHOP', 'È troppo tardi per farlo dall’app: chiama il negozio.');
  }
  return appointment;
}

export const move = customerMutation({
  args: { id: v.id('appointments'), start: v.number() },
  handler: async (ctx, args) => {
    const settings = await loadSettings(ctx);
    const appointment = await findChangeable(ctx, settings, args.id);
    if (appointment.start === args.start) return null;
    assertCanBook(ctx, settings);
    const duration = appointment.end - appointment.start;
    await assertFree(ctx, settings, args.start, duration / MINUTE_MS, args.id);
    await countOperation(ctx);
    await ctx.db.patch('appointments', args.id, { start: args.start, end: args.start + duration });
    await recordAudit(ctx, CUSTOMER_ACTOR, 'appointment.move', {
      clientId: ctx.client._id,
      details: { from: appointment.start, to: args.start },
    });
    await announce(ctx, ctx.client, args.id, 'customer');
    return null;
  },
});

/** Disdire resta possibile anche a prenotazioni chiuse: libera un orario. */
export const cancel = customerMutation({
  args: { id: v.id('appointments') },
  handler: async (ctx, args) => {
    const settings = await loadSettings(ctx);
    const appointment = await findChangeable(ctx, settings, args.id);
    await ctx.db.patch('appointments', args.id, { status: 'cancelled_by_client' });
    await recordAudit(ctx, CUSTOMER_ACTOR, 'appointment.status', {
      clientId: ctx.client._id,
      details: { start: appointment.start, status: 'cancelled_by_client' },
    });
    await announce(ctx, ctx.client, args.id, 'customer');
    return null;
  },
});
