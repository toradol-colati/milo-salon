import { v } from 'convex/values';

import { DEFAULT_SETTINGS, SLOT_STEP_OPTIONS } from '../shared/defaults';
import { missingForBooking } from '../shared/booking';
import { isValidEmail } from '../shared/email';
import { isValidPhone, normalizePhone } from '../shared/phone';
import { validateWeeklyHours } from '../shared/slots';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit } from './lib/audit';
import { emailReady } from './lib/email';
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
  // `emailReady` non è un'impostazione: dice se il server sa spedire email.
  handler: async (ctx) => ({ ...(await loadSettings(ctx)), emailReady: emailReady() }),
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
  noShowLimit: 'limite di assenze',
  reminderHours: 'promemoria',
  bookingEnabled: 'prenotazioni dei clienti',
  legalName: 'titolare dei dati',
  vatNumber: 'partita IVA',
  privacyEmail: 'email per la privacy',
  retentionMonths: 'conservazione delle schede',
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
    noShowLimit: v.optional(v.number()),
    reminderHours: v.optional(v.number()),
    bookingEnabled: v.optional(v.boolean()),
    legalName: v.optional(v.string()),
    vatNumber: v.optional(v.string()),
    privacyEmail: v.optional(v.string()),
    /** `null` toglie la scadenza: le schede restano per sempre. */
    retentionMonths: v.optional(v.union(v.number(), v.null())),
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

    if (args.noShowLimit !== undefined) {
      assertWholeNumberInRange(args.noShowLimit, 0, 20, 'Limite di assenze');
      changes.noShowLimit = args.noShowLimit;
    }
    if (args.reminderHours !== undefined) {
      assertWholeNumberInRange(args.reminderHours, 0, 72, 'Ore del promemoria');
      changes.reminderHours = args.reminderHours;
    }
    if (args.legalName !== undefined) {
      const legalName = args.legalName.trim();
      if (legalName.length > 120) {
        throw appError('INVALID', 'Il nome del titolare è troppo lungo.');
      }
      changes.legalName = legalName;
    }
    if (args.vatNumber !== undefined) {
      const vatNumber = args.vatNumber.replace(/\s/g, '');
      if (vatNumber !== '' && !/^\d{11}$/.test(vatNumber)) {
        throw appError('INVALID', 'La partita IVA ha 11 cifre.');
      }
      changes.vatNumber = vatNumber;
    }
    if (args.privacyEmail !== undefined) {
      const privacyEmail = args.privacyEmail.trim().toLowerCase();
      if (privacyEmail !== '' && !isValidEmail(privacyEmail)) {
        throw appError('INVALID', 'L’indirizzo email non sembra valido.');
      }
      changes.privacyEmail = privacyEmail;
    }
    if (args.retentionMonths !== undefined) {
      if (args.retentionMonths !== null) {
        assertWholeNumberInRange(args.retentionMonths, 6, 120, 'Mesi di conservazione');
      }
      changes.retentionMonths = args.retentionMonths ?? undefined;
    }
    if (args.bookingEnabled !== undefined) changes.bookingEnabled = args.bookingEnabled;

    const saved = await ctx.db.query('settings').first();
    const before: Settings = saved ?? DEFAULT_SETTINGS;
    const after = { ...before, ...changes };
    // Vale aprendo le prenotazioni, e anche dopo: finché sono aperte questi
    // dati non si possono svuotare, perché l'informativa li mostra.
    if (after.bookingEnabled === true) {
      const missing = missingForBooking({
        ...after,
        // Se le email si guastano a prenotazioni aperte, Milo deve poter cambiare il resto.
        emailReady: before.bookingEnabled === true || emailReady(),
      });
      if (missing.length > 0) {
        throw appError('INVALID', `Per aprire le prenotazioni manca: ${missing.join(', ')}.`);
      }
    }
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
