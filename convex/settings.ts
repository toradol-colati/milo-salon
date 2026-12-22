import { v } from 'convex/values';

import { DEFAULT_SETTINGS, SLOT_STEP_OPTIONS } from '../shared/defaults';
import { isValidPhone, normalizePhone } from '../shared/phone';
import { validateWeeklyHours } from '../shared/slots';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit } from './lib/audit';
import { openingBand } from './schema';

export type Settings = Omit<Doc<'settings'>, '_id' | '_creationTime'>;

/** Le impostazioni salvate, oppure i valori di partenza se non ce ne sono ancora. */
export async function loadSettings(ctx: QueryCtx | MutationCtx): Promise<Settings> {
  const saved = await ctx.db.query('settings').first();
  if (saved === null) return DEFAULT_SETTINGS;
  const { _id, _creationTime, ...settings } = saved;
  return settings;
}

export const get = staffQuery({
  args: {},
  handler: async (ctx) => await loadSettings(ctx),
});

/** Come si chiama ogni impostazione nel registro delle attività. */
const SETTING_LABELS: Record<keyof Settings, string> = {
  shopName: 'nome del negozio',
  address: 'indirizzo',
  phone: 'telefono',
  weeklyHours: 'orari di apertura',
  slotStepMinutes: 'passo degli orari',
  minAdvanceMinutes: 'anticipo minimo',
  cancellationNoticeMinutes: 'preavviso per disdire',
  bookingHorizonDays: 'giorni prenotabili',
  maxFutureBookingsPerClient: 'prenotazioni per cliente',
};

function assertWholeNumberInRange(value: number, min: number, max: number, label: string) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw appError('INVALID', `${label}: inserisci un numero tra ${min} e ${max}.`);
  }
}

export const update = staffMutation({
  args: {
    shopName: v.optional(v.string()),
    address: v.optional(v.string()),
    phone: v.optional(v.string()),
    weeklyHours: v.optional(v.array(v.array(openingBand))),
    slotStepMinutes: v.optional(v.number()),
    minAdvanceMinutes: v.optional(v.number()),
    cancellationNoticeMinutes: v.optional(v.number()),
    bookingHorizonDays: v.optional(v.number()),
    maxFutureBookingsPerClient: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const changes: Partial<Settings> = {};

    if (args.shopName !== undefined) {
      const shopName = args.shopName.trim();
      if (shopName.length === 0 || shopName.length > 60) {
        throw appError('INVALID', 'Il nome del negozio deve avere tra 1 e 60 caratteri.');
      }
      changes.shopName = shopName;
    }
    if (args.address !== undefined) {
      const address = args.address.trim();
      if (address.length > 200) {
        throw appError('INVALID', 'L’indirizzo è troppo lungo.');
      }
      changes.address = address;
    }
    if (args.phone !== undefined) {
      const phone = normalizePhone(args.phone);
      if (phone !== '' && !isValidPhone(phone)) {
        throw appError('INVALID', 'Il numero di telefono non sembra valido.');
      }
      changes.phone = phone;
    }
    if (args.weeklyHours !== undefined) {
      const problem = validateWeeklyHours(args.weeklyHours);
      if (problem !== null) {
        throw appError('INVALID', problem);
      }
      changes.weeklyHours = args.weeklyHours;
    }
    if (args.slotStepMinutes !== undefined) {
      if (!SLOT_STEP_OPTIONS.includes(args.slotStepMinutes)) {
        throw appError('INVALID', 'Passo degli orari non valido.');
      }
      changes.slotStepMinutes = args.slotStepMinutes;
    }
    if (args.minAdvanceMinutes !== undefined) {
      assertWholeNumberInRange(args.minAdvanceMinutes, 0, 7 * 24 * 60, 'Anticipo minimo');
      changes.minAdvanceMinutes = args.minAdvanceMinutes;
    }
    if (args.cancellationNoticeMinutes !== undefined) {
      assertWholeNumberInRange(args.cancellationNoticeMinutes, 0, 7 * 24 * 60, 'Preavviso di disdetta');
      changes.cancellationNoticeMinutes = args.cancellationNoticeMinutes;
    }
    if (args.bookingHorizonDays !== undefined) {
      assertWholeNumberInRange(args.bookingHorizonDays, 1, 365, 'Giorni prenotabili in anticipo');
      changes.bookingHorizonDays = args.bookingHorizonDays;
    }
    if (args.maxFutureBookingsPerClient !== undefined) {
      assertWholeNumberInRange(args.maxFutureBookingsPerClient, 1, 20, 'Prenotazioni per cliente');
      changes.maxFutureBookingsPerClient = args.maxFutureBookingsPerClient;
    }

    const saved = await ctx.db.query('settings').first();
    const before: Settings = saved ?? DEFAULT_SETTINGS;
    const changed = (Object.keys(changes) as (keyof Settings)[]).filter(
      (key) => JSON.stringify(changes[key]) !== JSON.stringify(before[key]),
    );
    if (saved === null) {
      await ctx.db.insert('settings', { ...DEFAULT_SETTINGS, ...changes });
    } else if (changed.length > 0) {
      await ctx.db.patch('settings', saved._id, changes);
    }
    if (changed.length > 0) {
      await recordAudit(ctx, ctx.staff.name, 'settings.update', {
        details: { fields: changed.map((key) => SETTING_LABELS[key]).join(', ') },
      });
    }
    return null;
  },
});
