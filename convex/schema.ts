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

/**
 * Chi ha creato l'appuntamento. Nella versione di prova esiste solo `staff`;
 * `app` arriva con la prenotazione dei clienti.
 */
export const appointmentSource = v.union(v.literal('staff'), v.literal('app'));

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
    /** Regole per la prenotazione dei clienti (v1). */
    minAdvanceMinutes: v.number(),
    cancellationNoticeMinutes: v.number(),
    bookingHorizonDays: v.number(),
    maxFutureBookingsPerClient: v.number(),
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
  })
    .index('by_phone', ['phone'])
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
  }).index('by_end', ['end']),
});
