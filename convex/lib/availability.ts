import { freeSlotStarts, type WeeklyHours } from '../../shared/slots';
import { addDays, dayBounds, isValidDateKey, type DateKey } from '../../shared/time';
import type { Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { appError } from './access';
import { appointmentsInRange, blocksInRange, occupiesTime } from './schedule';

/** Quanti giorni si possono chiedere insieme: l'app ne chiede sette. */
const MAX_DAYS = 14;

type Input = {
  from: DateKey;
  days: number;
  durationMinutes: number;
  settings: { weeklyHours: WeeklyHours; slotStepMinutes: number };
  /** L'appuntamento che si sta spostando: il suo orario conta come libero. */
  excludeId?: Id<'appointments'>;
};

/**
 * Gli orari liberi giorno per giorno. Dice solo quali sono liberi: di chi e di
 * che cosa occupa gli altri non esce nulla.
 *
 * Non guarda che ora è: toglie l'app gli orari passati, e il server ricontrolla
 * al momento di prenotare. Così la risposta dipende solo dall'agenda, e Convex
 * può tenerla in memoria e darla uguale a tutti i clienti che la chiedono.
 */
export async function freeStarts(ctx: QueryCtx | MutationCtx, input: Input) {
  if (
    !isValidDateKey(input.from) ||
    !Number.isInteger(input.days) ||
    input.days < 1 ||
    input.days > MAX_DAYS
  ) {
    throw appError('INVALID', 'Intervallo di date non valido.');
  }
  const range = {
    start: dayBounds(input.from).start,
    end: dayBounds(addDays(input.from, input.days - 1)).end,
  };
  const [appointments, blocks] = await Promise.all([
    appointmentsInRange(ctx, range),
    blocksInRange(ctx, range),
  ]);
  const busy = [
    ...appointments.filter(
      (appointment) => appointment._id !== input.excludeId && occupiesTime(appointment),
    ),
    ...blocks,
  ].map(({ start, end }) => ({ start, end }));

  return Array.from({ length: input.days }, (_, index) => {
    const dateKey = addDays(input.from, index);
    return {
      dateKey,
      starts: freeSlotStarts({
        dateKey,
        weeklyHours: input.settings.weeklyHours,
        busy,
        durationMinutes: input.durationMinutes,
        stepMinutes: input.settings.slotStepMinutes,
      }),
    };
  });
}
