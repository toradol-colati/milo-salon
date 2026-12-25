import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const openingBand = v.object({
  /** Minuti dalla mezzanotte, ora di negozio. */
  start: v.number(),
  end: v.number(),
});

export const appointmentStatus = v.union(
  v.literal('confirmed'),
  v.literal('completed'),
  v.literal('no_show'),
  v.literal('cancelled_by_shop'),
  v.literal('cancelled_by_client'),
);

/** Chi ha creato l'appuntamento: `staff` Milo, `app` il cliente da solo. */
export const appointmentSource = v.union(v.literal('staff'), v.literal('app'));

/**
 * Ciò che una scheda ha in più quando il cliente ha un account. Sta sulla
 * scheda e non in una tabella a parte: ogni chiamata di un cliente parte da
 * `userId`, e così trova tutto con una lettura sola.
 */
const customerFields = {
  /** L'id dell'utente di Better Auth. Assente se il cliente non ha un account. */
  userId: v.optional(v.string()),
  /** Vero se Milo ha deciso che questo cliente prenota solo chiamando. */
  bookingBlocked: v.optional(v.boolean()),
  /** Vero se il cliente non vuole il promemoria prima dell'appuntamento. */
  remindersOff: v.optional(v.boolean()),
  /** Quando ha confermato di aver letto l'informativa, e quale versione. */
  privacyAcceptedAt: v.optional(v.number()),
  privacyVersion: v.optional(v.string()),
};

export default defineSchema({
  /** Chi può usare l'agenda. `userId` è l'id utente di Better Auth. */
  staff: defineTable({
    userId: v.string(),
    name: v.string(),
    role: v.literal('admin'),
  }).index('by_userId', ['userId']),

  /** Un solo documento con dati del negozio, orari e regole. */
  settings: defineTable({
    shopName: v.string(),
    address: v.string(),
    phone: v.string(),
    /** Sette elenchi di fasce, da lunedì a domenica. */
    weeklyHours: v.array(v.array(openingBand)),
    slotStepMinutes: v.number(),
    /** Regole per la prenotazione dei clienti. */
    minAdvanceMinutes: v.number(),
    cancellationNoticeMinutes: v.number(),
    bookingHorizonDays: v.number(),
    maxFutureBookingsPerClient: v.number(),
    /** Dopo quante assenze si prenota solo chiamando. Zero o assente: mai. */
    noShowLimit: v.optional(v.number()),
    /** Quante ore prima parte il promemoria. Zero: nessuno. Assente: DEFAULT_REMINDER_HOURS. */
    reminderHours: v.optional(v.number()),
    /** Vero quando i clienti possono registrarsi e prenotare. */
    bookingEnabled: v.optional(v.boolean()),
    /** Chi risponde dei dati (il titolare del trattamento): compare nell'informativa. */
    legalName: v.optional(v.string()),
    vatNumber: v.optional(v.string()),
    privacyEmail: v.optional(v.string()),
    /** Dopo quanti mesi senza appuntamenti una scheda si elimina. Assente: mai. */
    retentionMonths: v.optional(v.number()),
  }),

  services: defineTable({
    name: v.string(),
    durationMinutes: v.number(),
    /** Assente finché il prezzo non è deciso. */
    priceCents: v.optional(v.number()),
    active: v.boolean(),
    sortOrder: v.number(),
  }),

  clients: defineTable({
    name: v.string(),
    /** Formato internazionale (`+39…`), oppure stringa vuota. */
    phone: v.string(),
    email: v.optional(v.string()),
    notes: v.optional(v.string()),
    noShowCount: v.number(),
    /** Nome senza accenti in minuscolo, poi il telefono: per la ricerca e l'ordine alfabetico. */
    searchText: v.string(),
    ...customerFields,
  })
    .index('by_phone', ['phone'])
    .index('by_email', ['email'])
    .index('by_userId', ['userId'])
    .index('by_searchText', ['searchText'])
    .searchIndex('search', { searchField: 'searchText' }),

  appointments: defineTable({
    clientId: v.id('clients'),
    serviceId: v.id('services'),
    /** Istanti UTC in millisecondi, fine esclusa. */
    start: v.number(),
    end: v.number(),
    status: appointmentStatus,
    source: appointmentSource,
    notes: v.optional(v.string()),
    /**
     * L'ultima cosa detta per email al cliente su questo appuntamento, e
     * quando. Confrontandola con lo stato di adesso si sa se c'è una novità
     * da scrivergli (convex/emails.ts).
     */
    told: v.optional(
      v.object({ status: appointmentStatus, start: v.number(), end: v.number(), at: v.number() }),
    ),
    /** L'orario per cui è già partito il promemoria. */
    remindedStart: v.optional(v.number()),
  })
    .index('by_start', ['start'])
    .index('by_client_start', ['clientId', 'start']),

  /** Periodi in cui non si prende nessuno: pause, impegni, ferie. */
  blocks: defineTable({
    start: v.number(),
    end: v.number(),
    /** Vero per i blocchi a giornate intere (ferie, chiusure). */
    allDay: v.boolean(),
    reason: v.optional(v.string()),
  })
    .index('by_end', ['end'])
    // Le chiusure lunghe sono poche, i blocchi di qualche ora molti: tenerli
    // separati evita di rileggere tutti quelli dell'anno a ogni agenda.
    .index('by_allDay_end', ['allDay', 'end']),

  /**
   * Il cestino: una scheda cliente eliminata, con i suoi appuntamenti, così
   * com'era. Dopo TRASH_DAYS giorni viene cancellata per sempre (convex/crons.ts).
   * La scheda e gli appuntamenti escono dalle loro tabelle: agenda, rubrica e
   * controllo degli orari non devono sapere nulla del cestino.
   */
  trash: defineTable({
    /** L'id che la scheda aveva in `clients`: serve al registro delle attività. */
    clientId: v.string(),
    deletedAt: v.number(),
    client: v.object({
      name: v.string(),
      phone: v.string(),
      email: v.optional(v.string()),
      notes: v.optional(v.string()),
      noShowCount: v.number(),
      ...customerFields,
    }),
    appointments: v.array(
      v.object({
        serviceId: v.id('services'),
        start: v.number(),
        end: v.number(),
        status: appointmentStatus,
        source: appointmentSource,
        notes: v.optional(v.string()),
      }),
    ),
  })
    .index('by_deletedAt', ['deletedAt'])
    .index('by_clientId', ['clientId'])
    .index('by_userId', ['client.userId']),

  /**
   * Registro delle attività: chi ha fatto cosa e quando (`_creationTime`).
   * Non contiene nomi, telefoni né note: il cliente è indicato con il suo id e
   * il nome si legge dalla scheda al momento di mostrare il registro. Così,
   * cancellata una scheda, nel registro non resta nulla di personale.
   */
  auditLog: defineTable({
    /** Nome di chi ha agito; `Sistema` per le operazioni automatiche. */
    actor: v.string(),
    action: v.string(),
    clientId: v.optional(v.string()),
    /** Dati dell'azione: orari, stati, nomi dei campi cambiati. */
    details: v.optional(v.record(v.string(), v.union(v.string(), v.number(), v.boolean()))),
  }).index('by_clientId', ['clientId']),

  /**
   * Tentativi di accesso falliti, per sospendere un indirizzo dopo troppi
   * errori (convex/signInGuard.ts). Dell'email si salva solo l'impronta.
   */
  signInFailures: defineTable({
    key: v.string(),
    count: v.number(),
    /** Inizio della serie di errori in corso. */
    since: v.number(),
    lockedUntil: v.optional(v.number()),
    /** Vero quando la sospensione in corso è già stata scritta nel registro. */
    notified: v.optional(v.boolean()),
    updatedAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_updatedAt', ['updatedAt']),

  /**
   * Chi ha cancellato l'account mentre poteva prenotare solo chiamando: senza,
   * basterebbe registrarsi di nuovo per ripartire da zero. Dell'email si salva
   * solo l'impronta, e per un tempo limitato (RESTRICTION_KEEP_DAYS).
   */
  restrictions: defineTable({
    key: v.string(),
    bookingBlocked: v.boolean(),
    noShowCount: v.number(),
    until: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_until', ['until']),

  /**
   * Contatori contro gli abusi: codici inviati, prenotazioni in un giorno
   * (convex/lib/limits.ts). Le chiavi non contengono indirizzi in chiaro.
   */
  limits: defineTable({
    key: v.string(),
    count: v.number(),
    /** Inizio e fine del periodo in cui si conta. */
    since: v.number(),
    until: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_until', ['until']),
});
