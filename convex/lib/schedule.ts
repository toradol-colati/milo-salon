import { MAX_APPOINTMENT_MINUTES } from '../../shared/defaults';
import { formatTimeRange } from '../../shared/format';
import { isWithinOpening, overlaps, type Interval } from '../../shared/slots';
import { dateKeyOf, MINUTE_MS } from '../../shared/time';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { loadSettings } from '../settings';
import { appError } from './access';

type Ctx = QueryCtx | MutationCtx;

const MAX_APPOINTMENT_MS = MAX_APPOINTMENT_MINUTES * MINUTE_MS;

/** Durata massima di una chiusura a giornate intere: un anno. Limita anche le letture di `blocksInRange`. */
export const MAX_BLOCK_MS = 366 * 24 * 60 * 60 * 1000;

/** Durata massima di un blocco a ore: un giorno, che al cambio dell'ora ne dura 25. */
export const MAX_TIMED_BLOCK_MS = 25 * 60 * 60 * 1000;

/** Un appuntamento disdetto non occupa più il suo orario. */
export function occupiesTime(appointment: Doc<'appointments'>): boolean {
  return (
    appointment.status !== 'cancelled_by_shop' && appointment.status !== 'cancelled_by_client'
  );
}

/** Tutti gli appuntamenti, anche disdetti, che toccano l'intervallo. */
export async function appointmentsInRange(ctx: Ctx, range: Interval) {
  // Nessun appuntamento dura più di MAX_APPOINTMENT_MINUTES: basta partire da lì.
  const candidates = await ctx.db
    .query('appointments')
    .withIndex('by_start', (q) =>
      q.gte('start', range.start - MAX_APPOINTMENT_MS).lt('start', range.end),
    )
    .collect();
  return candidates.filter((appointment) => appointment.end > range.start);
}

export async function blocksInRange(ctx: Ctx, range: Interval) {
  // Un blocco che tocca l'intervallo finisce dopo il suo inizio e non oltre la
  // sua fine più la durata massima, che per i blocchi a ore è molto più corta:
  // così una pausa bloccata ogni giorno dell'anno non si rilegge ogni volta.
  const ending = (allDay: boolean, maxDuration: number) =>
    ctx.db
      .query('blocks')
      .withIndex('by_allDay_end', (q) =>
        q.eq('allDay', allDay).gt('end', range.start).lte('end', range.end + maxDuration),
      )
      .collect();
  const candidates = await Promise.all([
    ending(false, MAX_TIMED_BLOCK_MS),
    ending(true, MAX_BLOCK_MS),
  ]);
  return candidates.flat().filter((block) => block.start < range.end);
}

/**
 * Lancia un errore se l'intervallo non è prenotabile.
 *
 * La sovrapposizione con un altro appuntamento è sempre vietata. Blocchi e
 * orari di apertura si possono scavalcare con `force`: lo fa Milo, dopo una
 * conferma, quando decide di prendere qualcuno fuori orario.
 *
 * Va chiamata dentro la mutation che scrive: le mutation di Convex sono
 * transazioni serializzabili, quindi due richieste per lo stesso orario non
 * possono passare entrambe.
 */
export async function assertSlotAvailable(
  ctx: MutationCtx,
  slot: Interval,
  options: { force: boolean; excludeId?: Id<'appointments'> },
): Promise<void> {
  const others = await appointmentsInRange(ctx, slot);
  const conflict = others.find(
    (other) => other._id !== options.excludeId && occupiesTime(other) && overlaps(slot, other),
  );
  if (conflict) {
    const client = await ctx.db.get('clients', conflict.clientId);
    throw appError(
      'OVERLAP',
      `Si sovrappone all’appuntamento di ${client?.name ?? 'un altro cliente'} (${formatTimeRange(conflict.start, conflict.end)}).`,
    );
  }
  if (options.force) return;

  const block = (await blocksInRange(ctx, slot)).at(0);
  if (block) {
    throw appError(
      'BLOCKED',
      block.reason
        ? `In quell’orario c’è un blocco: ${block.reason}.`
        : 'In quell’orario c’è un blocco.',
    );
  }
  const settings = await loadSettings(ctx);
  if (!isWithinOpening(slot, dateKeyOf(slot.start), settings.weeklyHours)) {
    throw appError('OUTSIDE_HOURS', 'L’orario è fuori dall’apertura del negozio.');
  }
}

/** Istante valido per un appuntamento o un blocco: minuto intero, in un arco di anni sensato. */
export function isValidInstant(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value % MINUTE_MS === 0 &&
    value > Date.UTC(2020, 0, 1) &&
    value < Date.UTC(2100, 0, 1)
  );
}
