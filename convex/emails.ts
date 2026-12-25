/**
 * Spedizione delle email con Resend (https://resend.com/docs/api-reference/emails/send-email).
 * Tutte le funzioni sono `internal`: dall'app non si può far partire un'email
 * scelta da chi chiama.
 */
import { v } from 'convex/values';

import { DEFAULT_REMINDER_HOURS } from '../shared/defaults';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type QueryCtx,
} from './_generated/server';
import {
  appointmentEmail,
  codeEmail,
  emailReady,
  noticeEmail,
  type AppointmentEmailKind,
  type EmailMessage,
} from './lib/email';
import { HOUR_MS } from './lib/limits';
import { loadSettings } from './settings';

const RESEND_URL = 'https://api.resend.com/emails';

/** Attese tra un tentativo e l'altro: un codice serve subito, il resto può aspettare. */
const RETRY_AFTER_MS = [2_000, 15_000, 60_000];

/** Un promemoria a meno di un'ora dall'appuntamento non serve più. */
const REMINDER_DEADLINE_MS = HOUR_MS;

async function send(message: EmailMessage): Promise<void> {
  // La stessa chiave a ogni tentativo: se il primo era arrivato, Resend non lo ripete.
  const idempotencyKey = crypto.randomUUID();
  for (let attempt = 0; ; attempt++) {
    let problem: string;
    let final = false;
    try {
      const response = await fetch(env.EMAIL_API_URL ?? RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (response.ok) return;
      problem = `risposta ${response.status}`;
      // Una richiesta sbagliata resta sbagliata: si riprova solo se è troppo presto o il servizio è giù.
      final = response.status < 500 && response.status !== 429;
    } catch {
      problem = 'servizio non raggiungibile';
    }
    const wait = RETRY_AFTER_MS[attempt];
    if (final || wait === undefined) {
      // Nei log va il fatto, mai l'indirizzo.
      throw new Error(`Email non spedita: ${problem}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

export const shop = internalQuery({
  args: {},
  handler: async (ctx) => {
    const { shopName, address, phone } = await loadSettings(ctx);
    return { shopName, address, phone };
  },
});

/** Il codice a sei cifre per registrarsi, reimpostare la password o cambiare email. */
export const sendCode = internalAction({
  args: { to: v.string(), code: v.string() },
  handler: async (ctx, args) => {
    if (!emailReady()) return null;
    await send(codeEmail(await ctx.runQuery(internal.emails.shop, {}), args.to, args.code));
    return null;
  },
});

export const sendNotice = internalAction({
  args: { to: v.string(), kind: v.union(v.literal('password'), v.literal('email')) },
  handler: async (ctx, args) => {
    if (!emailReady()) return null;
    await send(noticeEmail(await ctx.runQuery(internal.emails.shop, {}), args.to, args.kind));
    return null;
  },
});

async function message(
  ctx: QueryCtx,
  client: Doc<'clients'>,
  appointment: Doc<'appointments'>,
  kind: AppointmentEmailKind,
): Promise<EmailMessage> {
  const [settings, service] = await Promise.all([
    loadSettings(ctx),
    ctx.db.get('services', appointment.serviceId),
  ]);
  return appointmentEmail(settings, client.email!, kind, {
    start: appointment.start,
    end: appointment.end,
    serviceName: service?.name ?? 'Servizio',
    previousStart: appointment.told?.start,
  });
}

/** Che cosa c'è da dire al cliente, rispetto a ciò che sa già. `null`: niente. */
function newsFor(appointment: Doc<'appointments'>): AppointmentEmailKind | null {
  const { status, told, start, end } = appointment;
  const knowsItIsOn = told?.status === 'confirmed';
  if (status === 'confirmed') {
    if (!knowsItIsOn) return 'confirmed';
    return told.start === start && told.end === end ? null : 'moved';
  }
  if (status === 'cancelled_by_shop' || status === 'cancelled_by_client') {
    return knowsItIsOn ? status : null;
  }
  return null;
}

/**
 * Prepara l'email e annota subito che il cliente è stato avvisato: due invii
 * in parallelo non possono preparare la stessa.
 */
export const claimNews = internalMutation({
  args: { id: v.id('appointments') },
  handler: async (ctx, args) => {
    const appointment = await ctx.db.get('appointments', args.id);
    if (appointment === null || appointment.start < Date.now()) return null;
    const client = await ctx.db.get('clients', appointment.clientId);
    if (client?.userId === undefined || client.email === undefined) return null;
    const kind = newsFor(appointment);
    if (kind === null) return null;
    const email = await message(ctx, client, appointment, kind);
    await ctx.db.patch('appointments', args.id, {
      told: {
        status: appointment.status,
        start: appointment.start,
        end: appointment.end,
        at: Date.now(),
      },
    });
    return email;
  },
});

export const announce = internalAction({
  args: { id: v.id('appointments') },
  handler: async (ctx, args) => {
    if (!emailReady()) return null;
    const email: EmailMessage | null = await ctx.runMutation(internal.emails.claimNews, args);
    if (email !== null) await send(email);
    return null;
  },
});

/**
 * Trova gli appuntamenti per cui è ora del promemoria e fa partire le email.
 * Gira ogni quarto d'ora (convex/crons.ts) e legge solo gli appuntamenti delle
 * prossime ore: così vale sempre l'orario e la regola di adesso, anche per
 * quelli spostati dopo.
 */
export const remind = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!emailReady()) return null;
    const hours = (await loadSettings(ctx)).reminderHours ?? DEFAULT_REMINDER_HOURS;
    if (hours === 0) return null;
    const now = Date.now();
    const lead = hours * HOUR_MS;
    const upcoming = ctx.db
      .query('appointments')
      .withIndex('by_start', (q) =>
        q.gte('start', now + REMINDER_DEADLINE_MS).lte('start', now + lead),
      );
    for await (const appointment of upcoming) {
      if (appointment.status !== 'confirmed' || appointment.remindedStart === appointment.start) {
        continue;
      }
      // Chi ha prenotato o spostato da poco ha appena ricevuto la conferma.
      if ((appointment.told?.at ?? appointment._creationTime) > appointment.start - lead) continue;
      const client = await ctx.db.get('clients', appointment.clientId);
      if (client?.userId === undefined || client.email === undefined || client.remindersOff) {
        continue;
      }
      await ctx.db.patch('appointments', appointment._id, { remindedStart: appointment.start });
      await ctx.scheduler.runAfter(0, internal.emails.sendReminder, {
        id: appointment._id,
        start: appointment.start,
      });
    }
    return null;
  },
});

export const reminderMessage = internalQuery({
  args: { id: v.id('appointments'), start: v.number() },
  handler: async (ctx, args) => {
    const appointment = await ctx.db.get('appointments', args.id);
    if (appointment === null || appointment.status !== 'confirmed') return null;
    if (appointment.start !== args.start) return null;
    const client = await ctx.db.get('clients', appointment.clientId);
    if (client?.email === undefined) return null;
    return await message(ctx, client, appointment, 'reminder');
  },
});

export const sendReminder = internalAction({
  args: { id: v.id('appointments'), start: v.number() },
  handler: async (ctx, args) => {
    const email: EmailMessage | null = await ctx.runQuery(internal.emails.reminderMessage, args);
    if (email !== null) await send(email);
    return null;
  },
});
