import { paginationOptsValidator } from 'convex/server';
import { v, type Infer } from 'convex/values';

import { isValidEmail } from '../shared/email';
import { formatMinutes } from '../shared/format';
import { isValidPhone, normalizePhone } from '../shared/phone';
import { addMonths, dayBounds, MINUTE_MS, toShopTime } from '../shared/time';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, type MutationCtx, type QueryCtx } from './_generated/server';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit, SYSTEM_ACTOR } from './lib/audit';
import { loadSettings } from './settings';

/** Minuscolo e senza accenti: "Nicolò" si trova anche scrivendo "nicolo". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Quante cifre bastano per trovare un numero cercandolo dalla fine. */
const MIN_PHONE_SEARCH_DIGITS = 3;

/** Oltre questa lunghezza il testo cercato viene tagliato: nessun nome è più lungo. */
const MAX_SEARCH_LENGTH = 60;

/** Quante schede al massimo in una pagina della rubrica. */
const MAX_PAGE = 100;

/** Quanti clienti propone la scelta rapida di un nuovo appuntamento. */
const SUGGESTIONS = 7;

const MAX_NOTES = 1000;

/** Quante altre schede con lo stesso numero si guardano. */
const MAX_DUPLICATES = 5;

/** Tetto agli appuntamenti di una scheda che si possono esportare o mettere nel cestino. */
export const MAX_CLIENT_APPOINTMENTS = 1000;

/**
 * Il testo su cui si cerca: il nome senza accenti, poi il numero di telefono.
 * La ricerca di Convex trova le parole dal loro inizio; per trovare un numero
 * anche scrivendone solo le ultime cifre si aggiungono le sue "code":
 * 3331234567, 331234567, 31234567… fino alle ultime tre cifre.
 */
export function buildSearchText(name: string, phone: string): string {
  const parts = [fold(name)];
  if (phone !== '') {
    const international = phone.slice(1);
    const national = phone.startsWith('+39') ? phone.slice(3) : international;
    parts.push(international);
    for (let from = 0; from + MIN_PHONE_SEARCH_DIGITS <= national.length; from++) {
      parts.push(national.slice(from));
    }
  }
  return [...new Set(parts)].join(' ');
}

type ClientInput = { name: string; phone?: string; email?: string; notes?: string };

export function cleanClientInput(input: ClientInput) {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > 60) {
    throw appError('INVALID', 'Il nome deve avere tra 1 e 60 caratteri.');
  }
  const phone = normalizePhone(input.phone ?? '');
  if (phone !== '' && !isValidPhone(phone)) {
    throw appError('INVALID', 'Il numero di telefono non sembra valido.');
  }
  const email = (input.email ?? '').trim().toLowerCase();
  if (email !== '' && !isValidEmail(email)) {
    throw appError('INVALID', 'L’indirizzo email non sembra valido.');
  }
  const notes = (input.notes ?? '').trim();
  if (notes.length > MAX_NOTES) {
    throw appError('INVALID', `Le note sono troppo lunghe (massimo ${MAX_NOTES} caratteri).`);
  }
  return {
    name,
    phone,
    email: email === '' ? undefined : email,
    notes: notes === '' ? undefined : notes,
    searchText: buildSearchText(name, phone),
  };
}

export async function findClientByPhone(ctx: QueryCtx | MutationCtx, phone: string) {
  if (phone === '') return null;
  const found = await ctx.db
    .query('clients')
    .withIndex('by_phone', (q) => q.eq('phone', phone))
    .take(MAX_DUPLICATES + 1);
  // Un cliente può registrarsi con un numero che era già in rubrica: finché
  // Milo non unisce le due schede, quella scritta da lui viene prima.
  return found.find((client) => client.userId === undefined) ?? found[0] ?? null;
}

/**
 * Che cosa ha risposto Milo quando il numero è di un cliente con un account:
 * `same` è la stessa persona, `other` è un'altra e le si fa una scheda sua.
 */
export const phoneOwner = v.union(v.literal('same'), v.literal('other'));

/**
 * Usata dall'inserimento rapido: se il numero è già in rubrica si riusa quel
 * cliente, altrimenti se ne crea uno nuovo. `created` dice quale dei due casi.
 *
 * Nome e telefono di chi si registra li scrive lui e nessuno li verifica: chi
 * mettesse quelli di un altro riceverebbe nell'app i suoi appuntamenti. Perciò
 * una scheda con un account non si riusa mai da sola, nemmeno se il nome
 * coincide: lo decide Milo.
 */
export async function findOrCreateClient(
  ctx: MutationCtx,
  input: { name: string; phone?: string; phoneOwner?: Infer<typeof phoneOwner> },
): Promise<{ id: Id<'clients'>; created: boolean }> {
  const client = cleanClientInput(input);
  const existing = await findClientByPhone(ctx, client.phone);
  if (existing !== null) {
    if (existing.userId === undefined || input.phoneOwner === 'same') {
      return { id: existing._id, created: false };
    }
    if (input.phoneOwner === undefined) {
      throw appError('CONFIRM_CLIENT', `Questo numero è di ${existing.name}, che ha un account nell’app.`);
    }
  }
  const id = await ctx.db.insert('clients', { ...client, noShowCount: 0 });
  return { id, created: true };
}

/** Il testo cercato, ripulito come `searchText`. Stringa vuota: nessuna ricerca. */
function cleanSearch(input: string): string {
  const text = fold(input.trim().slice(0, MAX_SEARCH_LENGTH));
  // Un numero scritto con gli spazi ("333 12") va cercato come una parola sola.
  return /^[\d\s+]+$/.test(text) ? text.replace(/[\s+]/g, '') : text;
}

/** Solo quello che un elenco mostra: note ed email restano sul server finché non si apre la scheda. */
function toRow(client: Doc<'clients'>) {
  return {
    _id: client._id,
    name: client.name,
    phone: client.phone,
    noShowCount: client.noShowCount,
    /** Chi ha un account vede nell'app gli appuntamenti presi per lui. */
    hasAccount: client.userId !== undefined,
  };
}

/**
 * La rubrica, una pagina alla volta: in ordine alfabetico, oppure per
 * pertinenza quando si cerca un nome o un numero.
 */
export const list = staffQuery({
  args: { search: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const paginationOpts = {
      ...args.paginationOpts,
      numItems: Math.min(args.paginationOpts.numItems, MAX_PAGE),
    };
    const text = cleanSearch(args.search);
    const result =
      text === ''
        ? await ctx.db.query('clients').withIndex('by_searchText').paginate(paginationOpts)
        : await ctx.db
            .query('clients')
            .withSearchIndex('search', (q) => q.search('searchText', text))
            .paginate(paginationOpts);
    return { ...result, page: result.page.map(toRow) };
  },
});

/** I primi clienti che corrispondono a ciò che Milo sta scrivendo, per sceglierne uno al volo. */
export const suggest = staffQuery({
  args: { search: v.string() },
  handler: async (ctx, args) => {
    const text = cleanSearch(args.search);
    const clients =
      text === ''
        ? await ctx.db.query('clients').withIndex('by_searchText').take(SUGGESTIONS)
        : await ctx.db
            .query('clients')
            .withSearchIndex('search', (q) => q.search('searchText', text))
            .take(SUGGESTIONS);
    return clients.map(toRow);
  },
});

/** I servizi di un gruppo di appuntamenti, leggendo ognuno una volta sola. */
export async function loadServices(
  ctx: QueryCtx | MutationCtx,
  appointments: { serviceId: Id<'services'> }[],
) {
  const ids = [...new Set(appointments.map((appointment) => appointment.serviceId))];
  const services = await Promise.all(ids.map((id) => ctx.db.get('services', id)));
  return new Map(ids.map((id, index) => [id, services[index]]));
}

export const get = staffQuery({
  args: { id: v.id('clients') },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) return null;
    const appointments = await ctx.db
      .query('appointments')
      .withIndex('by_client_start', (q) => q.eq('clientId', args.id))
      .order('desc')
      .take(50);
    const services = await loadServices(ctx, appointments);
    const sameNumber =
      client.phone === ''
        ? []
        : await ctx.db
            .query('clients')
            .withIndex('by_phone', (q) => q.eq('phone', client.phone))
            .take(MAX_DUPLICATES + 1);
    return {
      client: {
        _id: client._id,
        name: client.name,
        phone: client.phone,
        email: client.email,
        notes: client.notes,
        noShowCount: client.noShowCount,
        hasAccount: client.userId !== undefined,
        bookingBlocked: client.bookingBlocked === true,
      },
      /** Altre schede con lo stesso numero: forse è la stessa persona. */
      duplicates: sameNumber
        .filter((other) => other._id !== client._id)
        .map((other) => ({
          _id: other._id,
          name: other.name,
          hasAccount: other.userId !== undefined,
        })),
      history: appointments.map((appointment) => ({
        _id: appointment._id,
        start: appointment.start,
        end: appointment.end,
        status: appointment.status,
        serviceName: services.get(appointment.serviceId)?.name ?? 'Servizio',
      })),
    };
  },
});

export const create = staffMutation({
  args: {
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const client = cleanClientInput(args);
    const existing = await findClientByPhone(ctx, client.phone);
    if (existing !== null) {
      throw appError('INVALID', `Questo numero è già in rubrica: ${existing.name}.`);
    }
    const id = await ctx.db.insert('clients', { ...client, noShowCount: 0 });
    await recordAudit(ctx, ctx.staff.name, 'client.create', { clientId: id });
    return id;
  },
});

const FIELD_LABELS = { name: 'nome', phone: 'telefono', email: 'email', notes: 'note' } as const;

export const update = staffMutation({
  args: {
    id: v.id('clients'),
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const current = await ctx.db.get('clients', args.id);
    if (current === null) {
      throw appError('NOT_FOUND', 'Cliente non trovato.');
    }
    const client = cleanClientInput(args);
    if (current.userId !== undefined && client.email !== current.email) {
      throw appError('INVALID', 'L’email di chi ha un account la cambia lui, dal suo profilo.');
    }
    if (client.phone !== current.phone) {
      const existing = await findClientByPhone(ctx, client.phone);
      if (existing !== null && existing._id !== args.id) {
        throw appError('INVALID', `Questo numero è già in rubrica: ${existing.name}.`);
      }
    }
    const changed = (Object.keys(FIELD_LABELS) as (keyof typeof FIELD_LABELS)[]).filter(
      (field) => client[field] !== current[field],
    );
    if (changed.length === 0) return null;
    await ctx.db.patch('clients', args.id, client);
    await recordAudit(ctx, ctx.staff.name, 'client.update', {
      clientId: args.id,
      details: { fields: changed.map((field) => FIELD_LABELS[field]).join(', ') },
    });
    return null;
  },
});

async function allAppointments(ctx: MutationCtx, clientId: Id<'clients'>) {
  const appointments = await ctx.db
    .query('appointments')
    .withIndex('by_client_start', (q) => q.eq('clientId', clientId))
    .take(MAX_CLIENT_APPOINTMENTS + 1);
  if (appointments.length > MAX_CLIENT_APPOINTMENTS) {
    throw appError('INVALID', 'Questa scheda ha troppi appuntamenti per farlo in una volta sola.');
  }
  return appointments;
}

/** Toglie una scheda dalla rubrica e la mette nel cestino con tutto il suo storico. */
export async function moveToTrash(ctx: MutationCtx, client: Doc<'clients'>) {
  const appointments = await allAppointments(ctx, client._id);
  const { _id, _creationTime, searchText: _searchText, ...card } = client;
  const trashId = await ctx.db.insert('trash', {
    clientId: _id,
    deletedAt: Date.now(),
    client: card,
    appointments: appointments.map((appointment) => ({
      serviceId: appointment.serviceId,
      start: appointment.start,
      end: appointment.end,
      status: appointment.status,
      source: appointment.source,
      notes: appointment.notes,
    })),
  });
  for (const appointment of appointments) {
    await ctx.db.delete('appointments', appointment._id);
  }
  await ctx.db.delete('clients', _id);
  return { trashId, appointments: appointments.length };
}

/**
 * Sposta nel cestino il cliente con tutto il suo storico. Da lì si può
 * riprendere per TRASH_DAYS giorni, o cancellare subito per sempre
 * (convex/trash.ts). Gli orari dei suoi appuntamenti tornano liberi. Se ha un
 * account, finché è nel cestino non può prenotare.
 */
export const remove = staffMutation({
  args: { id: v.id('clients') },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) return null;
    const { trashId, appointments } = await moveToTrash(ctx, client);
    await recordAudit(ctx, ctx.staff.name, 'client.trash', {
      clientId: args.id,
      details: { appointments },
    });
    return trashId;
  },
});

/** Sospende o riattiva la prenotazione dall'app per un cliente: le telefonate restano. */
export const setBookingBlocked = staffMutation({
  args: { id: v.id('clients'), blocked: v.boolean() },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) {
      throw appError('NOT_FOUND', 'Cliente non trovato.');
    }
    if ((client.bookingBlocked === true) === args.blocked) return null;
    await ctx.db.patch('clients', args.id, { bookingBlocked: args.blocked ? true : undefined });
    await recordAudit(ctx, ctx.staff.name, 'client.block', {
      clientId: args.id,
      details: { blocked: args.blocked },
    });
    return null;
  },
});

/** Le righe del registro che parlavano di una scheda ne indicano un'altra. */
export async function repointAudit(ctx: MutationCtx, from: string, to: Id<'clients'>) {
  const entries = await ctx.db
    .query('auditLog')
    .withIndex('by_clientId', (q) => q.eq('clientId', from))
    .take(1000);
  for (const entry of entries) {
    await ctx.db.patch('auditLog', entry._id, { clientId: to });
  }
}

/**
 * Unisce due schede della stessa persona: succede quando un cliente che era
 * già in rubrica si registra da solo. Resta `into`, che riceve appuntamenti,
 * note, assenze e, se `from` lo aveva, l'account.
 */
export const merge = staffMutation({
  args: { from: v.id('clients'), into: v.id('clients') },
  handler: async (ctx, args) => {
    if (args.from === args.into) {
      throw appError('INVALID', 'Sono la stessa scheda.');
    }
    const [from, into] = await Promise.all([
      ctx.db.get('clients', args.from),
      ctx.db.get('clients', args.into),
    ]);
    if (from === null || into === null) {
      throw appError('NOT_FOUND', 'Cliente non trovato.');
    }
    if (from.userId !== undefined && into.userId !== undefined) {
      throw appError('INVALID', 'Hanno tutti e due un account: non si possono unire.');
    }
    const appointments = await allAppointments(ctx, args.from);
    const owner = from.userId !== undefined ? from : into;
    const notes = [into.notes, from.notes].filter(Boolean).join('\n').slice(0, MAX_NOTES);
    const phone = into.phone === '' ? from.phone : into.phone;
    await ctx.db.delete('clients', args.from);
    await ctx.db.patch('clients', args.into, {
      phone,
      searchText: buildSearchText(into.name, phone),
      email: owner.email ?? into.email ?? from.email,
      notes: notes === '' ? undefined : notes,
      noShowCount: into.noShowCount + from.noShowCount,
      userId: owner.userId,
      privacyAcceptedAt: owner.privacyAcceptedAt,
      privacyVersion: owner.privacyVersion,
      remindersOff: owner.remindersOff,
      bookingBlocked: from.bookingBlocked === true || into.bookingBlocked === true ? true : undefined,
    });
    for (const appointment of appointments) {
      await ctx.db.patch('appointments', appointment._id, { clientId: args.into });
    }
    await repointAudit(ctx, args.from, args.into);
    await recordAudit(ctx, ctx.staff.name, 'client.merge', { clientId: args.into });
    return null;
  },
});

/** Quante schede controlla per volta la pulizia di quelle vecchie. */
const EXPIRE_BATCH = 100;

/**
 * Pulizia settimanale: mette nel cestino chi non viene da più mesi di quelli
 * scelti da Milo (`retentionMonths`). Senza una scelta non tocca nulla.
 */
export const expireInactive = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { retentionMonths } = await loadSettings(ctx);
    if (retentionMonths === undefined) return null;
    const { dateKey } = toShopTime(Date.now());
    const cutoff = dayBounds(addMonths(dateKey, -retentionMonths)).start;
    const result = await ctx.db
      .query('clients')
      .paginate({ cursor: args.cursor ?? null, numItems: EXPIRE_BATCH });
    for (const client of result.page) {
      if (client._creationTime >= cutoff) continue;
      const last = await ctx.db
        .query('appointments')
        .withIndex('by_client_start', (q) => q.eq('clientId', client._id))
        .order('desc')
        .first();
      if (last !== null && last.start >= cutoff) continue;
      await moveToTrash(ctx, client);
      await recordAudit(ctx, SYSTEM_ACTOR, 'client.expire', { clientId: client._id });
    }
    if (!result.isDone) {
      await ctx.scheduler.runAfter(0, internal.clients.expireInactive, {
        cursor: result.continueCursor,
      });
    }
    return null;
  },
});

const STATUS_LABELS: Record<Doc<'appointments'>['status'], string> = {
  confirmed: 'confermato',
  completed: 'fatto',
  no_show: 'non si è presentato',
  cancelled_by_shop: 'disdetto dal negozio',
  cancelled_by_client: 'disdetto dal cliente',
};

/**
 * Tutti i dati che l'app conserva su un cliente, in una forma che si può
 * consegnare a lui (diritto di accesso e portabilità).
 */
export async function describeClientData(ctx: MutationCtx, client: Doc<'clients'>) {
  const appointments = await allAppointments(ctx, client._id);
  const services = await loadServices(ctx, appointments);
  const settings = await loadSettings(ctx);
  const day = (instant: number) => toShopTime(instant).dateKey;
  return {
    negozio: settings.shopName,
    esportato_il: day(Date.now()),
    cliente: {
      nome: client.name,
      telefono: client.phone === '' ? null : client.phone,
      email: client.email ?? null,
      note: client.notes ?? null,
      assenze: client.noShowCount,
      in_rubrica_dal: day(client._creationTime),
      ha_un_account: client.userId !== undefined,
      informativa_letta_il:
        client.privacyAcceptedAt === undefined ? null : day(client.privacyAcceptedAt),
      promemoria: client.remindersOff !== true,
      prenotazione_dall_app_sospesa: client.bookingBlocked === true,
    },
    appuntamenti: appointments.map((appointment) => {
      const start = toShopTime(appointment.start);
      return {
        giorno: start.dateKey,
        ora: formatMinutes(start.minutes),
        durata_minuti: (appointment.end - appointment.start) / MINUTE_MS,
        servizio: services.get(appointment.serviceId)?.name ?? 'Servizio',
        stato: STATUS_LABELS[appointment.status],
        preso_da: appointment.source === 'app' ? 'cliente' : 'negozio',
        nota: appointment.notes ?? null,
      };
    }),
  };
}

/** È una mutation e non una query perché la consegna va annotata nel registro. */
export const exportData = staffMutation({
  args: { id: v.id('clients') },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) {
      throw appError('NOT_FOUND', 'Cliente non trovato.');
    }
    const data = await describeClientData(ctx, client);
    await recordAudit(ctx, ctx.staff.name, 'client.export', { clientId: args.id });
    return data;
  },
});
