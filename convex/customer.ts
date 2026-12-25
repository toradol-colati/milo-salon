/**
 * Ciò che un cliente legge e cambia di sé. Le funzioni partono dalla sua
 * scheda (`ctx.client`), trovata dalla sessione: nessuna accetta l'id di un
 * altro cliente, e nessuna dice se un altro esiste.
 */
import { v } from 'convex/values';

import { overNoShowLimit } from '../shared/booking';
import { PRIVACY_VERSION } from '../shared/privacy';
import { buildSearchText, cleanClientInput, describeClientData, loadServices } from './clients';
import { accountMutation, appError, customerMutation, customerQuery, findCustomer, findStaff } from './lib/access';
import { findAuthUser, takeRestriction } from './lib/accounts';
import { CUSTOMER_ACTOR, recordAudit } from './lib/audit';
import { DAY_MS, hitLimit } from './lib/limits';
import { loadSettings } from './settings';

const MAX_UPCOMING = 20;
const MAX_PAST = 20;
const CHANGES_PER_DAY = 20;

function requirePhone(phone: string) {
  if (phone === '') {
    throw appError('INVALID', 'Serve un numero di telefono: è così che il negozio ti raggiunge.');
  }
}

/**
 * Completa la registrazione: collega l'account a una scheda della rubrica.
 *
 * Se Milo aveva già scritto la stessa email su una scheda, è quella: l'email è
 * stata verificata con un codice, quindi è davvero la sua. Il telefono invece
 * non lo verifica nessuno, e da solo non apre nulla: con lo stesso numero di
 * un'altra scheda se ne crea una nuova, e Milo le unisce se è la stessa
 * persona. Così nessuno arriva agli appuntamenti di un altro scrivendo il suo
 * numero.
 */
export const enroll = accountMutation({
  args: { name: v.string(), phone: v.string(), privacyVersion: v.string() },
  handler: async (ctx, args) => {
    const userId = ctx.identity.subject;
    if ((await findStaff(ctx, ctx.identity)) !== null) {
      throw appError('INVALID', 'Questo account gestisce già l’agenda.');
    }
    if ((await findCustomer(ctx, userId)) !== null) return null;
    const settings = await loadSettings(ctx);
    if (settings.bookingEnabled !== true) {
      throw appError('CALL_SHOP', 'In questo momento le prenotazioni dall’app sono chiuse: chiama il negozio.');
    }
    if (args.privacyVersion !== PRIVACY_VERSION) {
      throw appError('INVALID', 'L’informativa è cambiata: aggiorna l’app e rileggila.');
    }
    const trashed = await ctx.db
      .query('trash')
      .withIndex('by_userId', (q) => q.eq('client.userId', userId))
      .first();
    if (trashed !== null) {
      throw appError('CALL_SHOP', 'Per prenotare di nuovo dall’app chiama il negozio.');
    }
    const user = await findAuthUser(ctx, userId);
    if (user === null || !user.emailVerified) {
      throw appError('FORBIDDEN', 'Prima conferma la tua email.');
    }
    const email = user.email.toLowerCase();
    const input = cleanClientInput({ name: args.name, phone: args.phone, email });
    requirePhone(input.phone);
    const account = {
      userId,
      privacyAcceptedAt: Date.now(),
      privacyVersion: args.privacyVersion,
    };
    // Cancellare l'account e rifarlo non toglie il blocco né le assenze.
    const restriction = await takeRestriction(ctx, email);
    const blocked = restriction?.bookingBlocked === true ? { bookingBlocked: true } : {};
    const noShowCount = restriction?.noShowCount ?? 0;

    const sameEmail = (
      await ctx.db
        .query('clients')
        .withIndex('by_email', (q) => q.eq('email', email))
        .take(5)
    ).filter((client) => client.userId === undefined);
    if (sameEmail.length === 1) {
      const [client] = sameEmail;
      const phone = client.phone === '' ? input.phone : client.phone;
      await ctx.db.patch('clients', client._id, {
        ...account,
        ...blocked,
        noShowCount: Math.max(client.noShowCount, noShowCount),
        phone,
        searchText: buildSearchText(client.name, phone),
      });
      await recordAudit(ctx, CUSTOMER_ACTOR, 'customer.join', {
        clientId: client._id,
        details: { linked: true },
      });
      return null;
    }
    const clientId = await ctx.db.insert('clients', { ...input, ...account, ...blocked, noShowCount });
    await recordAudit(ctx, CUSTOMER_ACTOR, 'customer.join', {
      clientId,
      details: { linked: false },
    });
    return null;
  },
});

/** Il profilo, e se per qualche motivo deve prenotare chiamando. */
export const profile = customerQuery({
  args: {},
  handler: async (ctx) => {
    const { client } = ctx;
    const { noShowLimit } = await loadSettings(ctx);
    return {
      name: client.name,
      phone: client.phone,
      remindersOff: client.remindersOff === true,
      mustCall: client.bookingBlocked === true || overNoShowLimit(client.noShowCount, noShowLimit),
    };
  },
});

/**
 * I suoi appuntamenti: quelli da `now` in poi e gli ultimi passati. L'istante
 * lo dice l'app: una query di Convex non deve leggere l'orologio, altrimenti
 * la risposta non si può tenere in memoria.
 */
export const appointments = customerQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const mine = () => ctx.db.query('appointments');
    const [upcoming, past] = await Promise.all([
      mine()
        .withIndex('by_client_start', (q) => q.eq('clientId', ctx.client._id).gte('start', args.now))
        .take(MAX_UPCOMING * 2),
      mine()
        .withIndex('by_client_start', (q) => q.eq('clientId', ctx.client._id).lt('start', args.now))
        .order('desc')
        .take(MAX_PAST),
    ]);
    const services = await loadServices(ctx, [...upcoming, ...past]);
    const toRow = (appointment: (typeof upcoming)[number]) => ({
      _id: appointment._id,
      start: appointment.start,
      end: appointment.end,
      status: appointment.status,
      serviceId: appointment.serviceId,
      serviceName: services.get(appointment.serviceId)?.name ?? 'Servizio',
      /** Falso se quel servizio non si prenota più: «Prenota di nuovo» non avrebbe senso. */
      bookable: services.get(appointment.serviceId)?.active === true,
    });
    return {
      upcoming: upcoming
        .filter((appointment) => appointment.status === 'confirmed')
        .slice(0, MAX_UPCOMING)
        .map(toRow),
      past: past.map(toRow),
    };
  },
});

export const updateProfile = customerMutation({
  args: {
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    remindersOff: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { client } = ctx;
    const input = cleanClientInput({
      name: args.name ?? client.name,
      phone: args.phone ?? client.phone,
    });
    if (args.phone !== undefined) requirePhone(input.phone);
    const fields = [
      ...(input.name !== client.name ? ['nome'] : []),
      ...(input.phone !== client.phone ? ['telefono'] : []),
    ];
    const remindersOff = args.remindersOff ?? client.remindersOff === true;
    if (fields.length === 0 && remindersOff === (client.remindersOff === true)) return null;
    if (!(await hitLimit(ctx, `profile:${client._id}`, CHANGES_PER_DAY, DAY_MS))) {
      throw appError('TOO_MANY', 'Troppe modifiche in un giorno. Riprova domani.');
    }
    await ctx.db.patch('clients', client._id, {
      name: input.name,
      phone: input.phone,
      searchText: input.searchText,
      remindersOff: remindersOff ? true : undefined,
    });
    if (fields.length > 0) {
      await recordAudit(ctx, CUSTOMER_ACTOR, 'client.update', {
        clientId: client._id,
        details: { fields: fields.join(', ') },
      });
    }
    return null;
  },
});

/** Una copia di tutto ciò che l'app conserva su di lui, note del negozio comprese. */
export const exportData = customerMutation({
  args: {},
  handler: async (ctx) => {
    const data = await describeClientData(ctx, ctx.client);
    await recordAudit(ctx, CUSTOMER_ACTOR, 'client.export', { clientId: ctx.client._id });
    return data;
  },
});
