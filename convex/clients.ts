import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';

import { formatMinutes } from '../shared/format';
import { isValidPhone, normalizePhone } from '../shared/phone';
import { MINUTE_MS, toShopTime } from '../shared/time';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { appError, staffMutation, staffQuery } from './lib/access';
import { recordAudit } from './lib/audit';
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

function cleanClientInput(input: ClientInput) {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > 60) {
    throw appError('INVALID', 'Il nome deve avere tra 1 e 60 caratteri.');
  }
  const phone = normalizePhone(input.phone ?? '');
  if (phone !== '' && !isValidPhone(phone)) {
    throw appError('INVALID', 'Il numero di telefono non sembra valido.');
  }
  const email = (input.email ?? '').trim().toLowerCase();
  if (email !== '' && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw appError('INVALID', 'L’indirizzo email non sembra valido.');
  }
  const notes = (input.notes ?? '').trim();
  if (notes.length > 1000) {
    throw appError('INVALID', 'Le note sono troppo lunghe (massimo 1000 caratteri).');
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
  return await ctx.db
    .query('clients')
    .withIndex('by_phone', (q) => q.eq('phone', phone))
    .first();
}

/**
 * Usata dall'inserimento rapido: se il numero è già in rubrica si riusa quel
 * cliente, altrimenti se ne crea uno nuovo. `created` dice quale dei due casi.
 */
export async function findOrCreateClient(
  ctx: MutationCtx,
  input: { name: string; phone?: string },
): Promise<{ id: Id<'clients'>; created: boolean }> {
  const client = cleanClientInput(input);
  const existing = await findClientByPhone(ctx, client.phone);
  if (existing !== null) return { id: existing._id, created: false };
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

/** I nomi dei servizi di un gruppo di appuntamenti, leggendo ogni servizio una volta sola. */
async function serviceNames(ctx: QueryCtx | MutationCtx, appointments: Doc<'appointments'>[]) {
  const names = new Map<Id<'services'>, string>();
  for (const appointment of appointments) {
    if (!names.has(appointment.serviceId)) {
      const service = await ctx.db.get('services', appointment.serviceId);
      names.set(appointment.serviceId, service?.name ?? 'Servizio');
    }
  }
  return names;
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
    const names = await serviceNames(ctx, appointments);
    return {
      client: {
        _id: client._id,
        name: client.name,
        phone: client.phone,
        email: client.email,
        notes: client.notes,
        noShowCount: client.noShowCount,
      },
      history: appointments.map((appointment) => ({
        _id: appointment._id,
        start: appointment.start,
        end: appointment.end,
        status: appointment.status,
        serviceName: names.get(appointment.serviceId)!,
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
    const existing = await findClientByPhone(ctx, client.phone);
    if (existing !== null && existing._id !== args.id) {
      throw appError('INVALID', `Questo numero è già in rubrica: ${existing.name}.`);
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

/**
 * Sposta nel cestino il cliente con tutto il suo storico. Da lì si può
 * riprendere per TRASH_DAYS giorni, o cancellare subito per sempre
 * (convex/trash.ts). Gli orari dei suoi appuntamenti tornano liberi.
 */
export const remove = staffMutation({
  args: { id: v.id('clients') },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) return null;
    const appointments = await allAppointments(ctx, args.id);
    const trashId = await ctx.db.insert('trash', {
      clientId: args.id,
      deletedAt: Date.now(),
      client: {
        name: client.name,
        phone: client.phone,
        email: client.email,
        notes: client.notes,
        noShowCount: client.noShowCount,
      },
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
    await ctx.db.delete('clients', args.id);
    await recordAudit(ctx, ctx.staff.name, 'client.trash', {
      clientId: args.id,
      details: { appointments: appointments.length },
    });
    return trashId;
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
 * consegnare a lui se li chiede (diritto di accesso e portabilità). È una
 * mutation e non una query perché la consegna va annotata nel registro.
 */
export const exportData = staffMutation({
  args: { id: v.id('clients') },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) {
      throw appError('NOT_FOUND', 'Cliente non trovato.');
    }
    const appointments = await allAppointments(ctx, args.id);
    const names = await serviceNames(ctx, appointments);
    const settings = await loadSettings(ctx);
    await recordAudit(ctx, ctx.staff.name, 'client.export', { clientId: args.id });
    return {
      negozio: settings.shopName,
      esportato_il: toShopTime(Date.now()).dateKey,
      cliente: {
        nome: client.name,
        telefono: client.phone === '' ? null : client.phone,
        email: client.email ?? null,
        note: client.notes ?? null,
        assenze: client.noShowCount,
        in_rubrica_dal: toShopTime(client._creationTime).dateKey,
      },
      appuntamenti: appointments.map((appointment) => {
        const start = toShopTime(appointment.start);
        return {
          giorno: start.dateKey,
          ora: formatMinutes(start.minutes),
          durata_minuti: (appointment.end - appointment.start) / MINUTE_MS,
          servizio: names.get(appointment.serviceId)!,
          stato: STATUS_LABELS[appointment.status],
          nota: appointment.notes ?? null,
        };
      }),
    };
  },
});
