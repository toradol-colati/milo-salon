import { formatPhone } from '@shared/phone';

import type { AppointmentStatus } from './types';

type Tone = 'neutral' | 'accent' | 'green' | 'danger';

/** Come si chiama e di che colore è ogni stato di un appuntamento. */
export const STATUS: Record<AppointmentStatus, { label: string; tone: Tone }> = {
  confirmed: { label: 'Confermato', tone: 'accent' },
  completed: { label: 'Fatto', tone: 'green' },
  no_show: { label: 'Non si è presentato', tone: 'danger' },
  cancelled_by_shop: { label: 'Disdetto dal negozio', tone: 'neutral' },
  cancelled_by_client: { label: 'Disdetto dal cliente', tone: 'neutral' },
};

/** "1 appuntamento", "3 appuntamenti" */
export function countAppointments(count: number): string {
  return count === 1 ? '1 appuntamento' : `${count} appuntamenti`;
}

/** "1 assenza", "3 assenze" */
export function countNoShows(count: number): string {
  return count === 1 ? '1 assenza' : `${count} assenze`;
}

/** La riga sotto il nome in rubrica: il telefono, e se ha un account. Vuota se non c'è nulla da dire. */
export function describeContact(client: { phone: string; hasAccount: boolean }): string {
  return [
    ...(client.phone ? [formatPhone(client.phone)] : []),
    ...(client.hasAccount ? ['ha un account'] : []),
  ].join(' · ');
}

/** Lo stato come lo legge il cliente, sul suo storico. Andato tutto bene, non c'è nulla da dire. */
export const CUSTOMER_STATUS: Record<AppointmentStatus, string | null> = {
  confirmed: null,
  completed: null,
  no_show: 'appuntamento mancato',
  cancelled_by_shop: 'disdetto dal negozio',
  cancelled_by_client: 'disdetto da te',
};
