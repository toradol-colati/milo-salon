import {
  formatDateLong,
  formatDateSpan,
  formatDateTime,
  formatTimeRange,
} from '../../shared/format';
import { dateKeyOf } from '../../shared/time';
import type { MutationCtx } from '../_generated/server';

/** Chi compare nel registro per le operazioni fatte dal server da solo. */
export const SYSTEM_ACTOR = 'Sistema';

/** Chi compare quando a farlo è stato il cliente: il nome sta già nella riga, dalla scheda. */
export const CUSTOMER_ACTOR = 'Cliente';

export type AuditAction =
  | 'appointment.create'
  | 'appointment.move'
  | 'appointment.service'
  | 'appointment.notes'
  | 'appointment.status'
  | 'client.create'
  | 'client.update'
  | 'client.trash'
  | 'client.restore'
  | 'client.erase'
  | 'client.export'
  | 'client.merge'
  | 'client.expire'
  | 'client.block'
  | 'customer.join'
  | 'customer.leave'
  | 'block.create'
  | 'block.remove'
  | 'service.create'
  | 'service.update'
  | 'settings.update'
  | 'auth.sign_in'
  | 'auth.locked'
  | 'auth.password'
  | 'auth.email'
  | 'auth.two_factor_on'
  | 'auth.two_factor_off'
  | 'auth.sessions_revoked';

export type AuditDetails = Record<string, string | number | boolean>;

/**
 * Aggiunge una riga al registro delle attività. Va chiamata dentro la mutation
 * che fa la modifica: se quella fallisce, anche la riga sparisce.
 *
 * In `details` non vanno mai nomi, telefoni, email o testi scritti a mano
 * (note, motivi): solo orari, stati e nomi dei campi cambiati.
 */
export async function recordAudit(
  ctx: MutationCtx,
  actor: string,
  action: AuditAction,
  entry: { clientId?: string; details?: AuditDetails } = {},
): Promise<void> {
  await ctx.db.insert('auditLog', {
    actor,
    action,
    clientId: entry.clientId,
    details: entry.details,
  });
}

function count(value: number, one: string, many: string): string {
  return value === 1 ? `1 ${one}` : `${value} ${many}`;
}

const STATUS_SENTENCE: Record<string, string> = {
  confirmed: 'Appuntamento rimesso in agenda',
  completed: 'Appuntamento segnato come fatto',
  no_show: 'Segnata un’assenza',
  cancelled_by_shop: 'Appuntamento disdetto',
  cancelled_by_client: 'Appuntamento disdetto dal cliente',
};

/** L'intervallo di un blocco: "24 – 27 dicembre" oppure "Giovedì 24 dicembre, 12:00 – 13:00". */
function describeInterval(details: AuditDetails): string {
  const start = Number(details.start);
  const end = Number(details.end);
  const firstDay = dateKeyOf(start);
  // La fine è esclusa: un blocco fino a mezzanotte finisce il giorno prima.
  const lastDay = dateKeyOf(end - 1);
  if (details.allDay === true) return formatDateSpan(firstDay, lastDay);
  return firstDay === lastDay
    ? `${formatDateLong(firstDay).toLowerCase()}, ${formatTimeRange(start, end)}`
    : `${formatDateSpan(firstDay, lastDay)}, ${formatTimeRange(start, end)}`;
}

/**
 * La frase che descrive una riga del registro. `client` è il nome letto
 * adesso dalla scheda, oppure "un cliente eliminato" se non esiste più.
 */
export function describeAudit(action: string, details: AuditDetails, client: string): string {
  const when = (key: string) => formatDateTime(Number(details[key]));
  switch (action as AuditAction) {
    case 'appointment.create':
      return `Nuovo appuntamento: ${client}, ${when('start')}, ${details.service}`;
    case 'appointment.move':
      return `Appuntamento spostato: ${client}, da ${when('from')} a ${when('to')}`;
    case 'appointment.service':
      return `Servizio cambiato in ${details.service}: ${client}, ${when('start')}`;
    case 'appointment.notes':
      return `Nota dell’appuntamento modificata: ${client}, ${when('start')}`;
    case 'appointment.status':
      return `${STATUS_SENTENCE[String(details.status)] ?? 'Appuntamento modificato'}: ${client}, ${when('start')}`;
    case 'client.create':
      return `Nuovo cliente: ${client}`;
    case 'client.update':
      return `Scheda modificata (${details.fields}): ${client}`;
    case 'client.trash': {
      const appointments = Number(details.appointments ?? 0);
      return appointments > 0
        ? `Cliente spostato nel cestino con ${count(appointments, 'appuntamento', 'appuntamenti')}: ${client}`
        : `Cliente spostato nel cestino: ${client}`;
    }
    case 'client.restore': {
      const cancelled = Number(details.cancelled ?? 0);
      return cancelled > 0
        ? `Cliente ripreso dal cestino: ${client}. ${count(cancelled, 'appuntamento disdetto', 'appuntamenti disdetti')} perché l’orario non era più libero`
        : `Cliente ripreso dal cestino: ${client}`;
    }
    case 'client.erase':
      return details.automatic === true
        ? 'Scheda di un cliente cancellata per sempre, alla scadenza del cestino'
        : 'Scheda di un cliente cancellata per sempre';
    case 'client.export':
      return `Dati esportati: ${client}`;
    case 'client.merge':
      return `Due schede unite in una: ${client}`;
    case 'client.expire':
      return `Cliente nel cestino, troppo tempo senza appuntamenti: ${client}`;
    case 'client.block':
      return details.blocked === true
        ? `Prenotazione dall’app sospesa: ${client}`
        : `Prenotazione dall’app riattivata: ${client}`;
    case 'customer.join':
      return details.linked === true
        ? `Account collegato alla scheda che c’era già: ${client}`
        : `Nuovo cliente registrato dall’app: ${client}`;
    case 'customer.leave': {
      const upcoming = Number(details.upcoming ?? 0);
      return upcoming > 0
        ? `Un cliente ha cancellato il suo account: ${count(upcoming, 'appuntamento futuro tolto', 'appuntamenti futuri tolti')} dall’agenda`
        : 'Un cliente ha cancellato il suo account';
    }
    case 'block.create': {
      const cancelled = Number(details.cancelled ?? 0);
      const base = `${details.allDay === true ? 'Chiusura aggiunta' : 'Orario bloccato'}: ${describeInterval(details)}`;
      return cancelled > 0
        ? `${base}, ${count(cancelled, 'appuntamento disdetto', 'appuntamenti disdetti')}`
        : base;
    }
    case 'block.remove':
      return `Chiusura tolta: ${describeInterval(details)}`;
    case 'service.create':
      return `Nuovo servizio: ${details.name}`;
    case 'service.update':
      return `Servizio modificato (${details.fields}): ${details.name}`;
    case 'settings.update':
      return `Impostazioni modificate: ${details.fields}`;
    case 'auth.sign_in':
      return 'Accesso all’app';
    case 'auth.locked':
      return `Accesso all’account di ${details.account} sospeso per 15 minuti: troppe password sbagliate`;
    case 'auth.password':
      return 'Password cambiata';
    case 'auth.email':
      return 'Email di accesso cambiata';
    case 'auth.two_factor_on':
      return 'Verifica in due passaggi attivata';
    case 'auth.two_factor_off':
      return 'Verifica in due passaggi disattivata';
    case 'auth.sessions_revoked':
      return 'Uscita da tutti gli altri dispositivi';
    default:
      return 'Modifica';
  }
}
