import { v } from 'convex/values';

import { CLIENT_LIST_LIMIT } from '../shared/defaults';
import { isValidPhone, normalizePhone } from '../shared/phone';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { appError, staffMutation, staffQuery } from './lib/access';

/** Minuscolo e senza accenti: "Nicolò" si trova anche scrivendo "nicolo". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Quante cifre bastano per trovare un numero cercandolo dalla fine. */
const MIN_PHONE_SEARCH_DIGITS = 3;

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

async function findByPhone(ctx: MutationCtx, phone: string) {
  if (phone === '') return null;
  return await ctx.db
    .query('clients')
    .withIndex('by_phone', (q) => q.eq('phone', phone))
    .first();
}

/**
 * Usata dall'inserimento rapido: se il numero è già in rubrica si riusa quel
 * cliente, altrimenti se ne crea uno nuovo.
 */
export async function findOrCreateClient(
  ctx: MutationCtx,
  input: { name: string; phone?: string },
): Promise<Id<'clients'>> {
  const client = cleanClientInput(input);
  const existing = await findByPhone(ctx, client.phone);
  if (existing !== null) return existing._id;
  return await ctx.db.insert('clients', { ...client, noShowCount: 0 });
}

export const list = staffQuery({
  args: { search: v.string() },
  handler: async (ctx, args) => {
    let text = fold(args.search.trim());
    if (text === '') {
      return await ctx.db.query('clients').withIndex('by_searchText').take(CLIENT_LIST_LIMIT);
    }
    // Un numero scritto con gli spazi ("333 12") va cercato come una parola sola.
    if (/^[\d\s+]+$/.test(text)) {
      text = text.replace(/[\s+]/g, '');
    }
    return await ctx.db
      .query('clients')
      .withSearchIndex('search', (q) => q.search('searchText', text))
      .take(30);
  },
});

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
    const history = await Promise.all(
      appointments.map(async (appointment) => {
        const service = await ctx.db.get('services', appointment.serviceId);
        return {
          _id: appointment._id,
          start: appointment.start,
          end: appointment.end,
          status: appointment.status,
          serviceName: service?.name ?? 'Servizio',
        };
      }),
    );
    return { client, history };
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
    const existing = await findByPhone(ctx, client.phone);
    if (existing !== null) {
      throw appError('INVALID', `Questo numero è già in rubrica: ${existing.name}.`);
    }
    return await ctx.db.insert('clients', { ...client, noShowCount: 0 });
  },
});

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
    const existing = await findByPhone(ctx, client.phone);
    if (existing !== null && existing._id !== args.id) {
      throw appError('INVALID', `Questo numero è già in rubrica: ${existing.name}.`);
    }
    await ctx.db.patch('clients', args.id, client);
    return null;
  },
});

/** Cancella il cliente con tutto il suo storico (diritto alla cancellazione dei dati). */
export const remove = staffMutation({
  args: { id: v.id('clients') },
  handler: async (ctx, args) => {
    const client = await ctx.db.get('clients', args.id);
    if (client === null) return null;
    const appointments = await ctx.db
      .query('appointments')
      .withIndex('by_client_start', (q) => q.eq('clientId', args.id))
      .collect();
    for (const appointment of appointments) {
      await ctx.db.delete('appointments', appointment._id);
    }
    await ctx.db.delete('clients', args.id);
    return null;
  },
});
