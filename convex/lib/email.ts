import { formatDateLong, formatDuration, formatTime } from '../../shared/format';
import { formatPhone } from '../../shared/phone';
import { dateKeyOf, MINUTE_MS } from '../../shared/time';
import { env } from '../_generated/server';

export type EmailMessage = { to: string; subject: string; text: string; html: string };

/** Vero quando il deployment sa spedire: senza, i clienti non possono registrarsi. */
export function emailReady(): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

type Shop = { shopName: string; address: string; phone: string };

type Content = {
  shop: Shop;
  subject: string;
  /** Il codice da copiare, in grande. */
  code?: string;
  paragraphs: string[];
  /** Righe in evidenza: quando, che servizio. */
  highlights?: string[];
  /** Vero per chiudere con il collegamento all'app, se la versione web esiste. */
  link?: boolean;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Un'email sola, uguale per tutte: testo semplice e HTML con gli stessi contenuti. */
function compose(to: string, content: Content): EmailMessage {
  const { shop } = content;
  const signature = [
    shop.shopName,
    ...(shop.address ? [shop.address] : []),
    ...(shop.phone ? [`Telefono ${formatPhone(shop.phone)}`] : []),
  ];
  const link = content.link ? env.SITE_URL : undefined;
  const text = [
    ...(content.highlights ? [content.highlights.join('\n')] : []),
    ...(content.code ? [content.code] : []),
    ...content.paragraphs,
    ...(link ? [link] : []),
    signature.join('\n'),
  ].join('\n\n');

  const paragraph = (body: string, style = '') =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:24px;${style}">${body}</p>`;
  const html = [
    '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>',
    '<body style="margin:0;padding:24px;background:#f6f1e9;color:#221c17;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">',
    '<div style="max-width:480px;margin:0 auto;padding:24px;background:#fffdf9;border-radius:16px">',
    ...(content.highlights
      ? [
          paragraph(
            content.highlights.map(escapeHtml).join('<br>'),
            'font-size:18px;line-height:28px;font-weight:600;',
          ),
        ]
      : []),
    ...(content.code
      ? [paragraph(escapeHtml(content.code), 'font-size:32px;line-height:40px;font-weight:700;letter-spacing:6px;')]
      : []),
    ...content.paragraphs.map((body) => paragraph(escapeHtml(body))),
    ...(link ? [paragraph(`<a href="${escapeHtml(link)}" style="color:#221c17">Apri l’app</a>`)] : []),
    paragraph(signature.map(escapeHtml).join('<br>'), 'margin:24px 0 0;font-size:14px;line-height:20px;color:#6b6157;'),
    '</div></body></html>',
  ].join('');
  return { to, subject: content.subject, text, html };
}

export function codeEmail(shop: Shop, to: string, code: string): EmailMessage {
  return compose(to, {
    shop,
    subject: `${code} è il tuo codice`,
    code,
    paragraphs: [
      'Scrivilo nell’app per continuare. Vale 10 minuti.',
      'Se non l’hai chiesto tu, ignora questa email: senza il codice nessuno può entrare. Non darlo a nessuno, nemmeno al negozio.',
    ],
  });
}

export type NoticeKind = 'password' | 'email';

/** Avviso di sicurezza: qualcuno ha cambiato la password o l'indirizzo dell'account. */
export function noticeEmail(shop: Shop, to: string, kind: NoticeKind): EmailMessage {
  const isPassword = kind === 'password';
  return compose(to, {
    shop,
    subject: isPassword ? 'La tua password è cambiata' : 'L’email del tuo account è cambiata',
    paragraphs: [
      isPassword
        ? 'La password del tuo account è stata cambiata adesso.'
        : 'Questo indirizzo non è più collegato al tuo account: da adesso si entra con quello nuovo.',
      isPassword
        ? 'Se non sei stato tu, apri l’app, scegli «Password dimenticata» e mettine una nuova. Poi avvisa il negozio.'
        : 'Se non hai chiesto tu il cambio, avvisa subito il negozio.',
    ],
  });
}

export type AppointmentEmailKind = 'confirmed' | 'moved' | 'cancelled_by_shop' | 'cancelled_by_client' | 'reminder';

const SUBJECT: Record<AppointmentEmailKind, string> = {
  confirmed: 'Appuntamento confermato',
  moved: 'Appuntamento spostato',
  cancelled_by_shop: 'Appuntamento disdetto dal negozio',
  cancelled_by_client: 'Hai disdetto l’appuntamento',
  reminder: 'Promemoria dell’appuntamento',
};

export function appointmentEmail(
  shop: Shop & { cancellationNoticeMinutes: number },
  to: string,
  kind: AppointmentEmailKind,
  appointment: { start: number; end: number; serviceName: string; previousStart?: number },
): EmailMessage {
  const day = (instant: number) => `${formatDateLong(dateKeyOf(instant))} alle ${formatTime(instant)}`;
  const minutes = (appointment.end - appointment.start) / MINUTE_MS;
  const notice = shop.cancellationNoticeMinutes;
  const change =
    notice > 0
      ? `Per spostarlo o disdirlo usa l’app fino a ${formatDuration(notice)} prima. Dopo, chiama il negozio.`
      : 'Per spostarlo o disdirlo usa l’app.';
  const paragraphs: Record<AppointmentEmailKind, string[]> = {
    confirmed: ['Il tuo appuntamento è in agenda.', change],
    moved: [
      appointment.previousStart !== undefined && appointment.previousStart !== appointment.start
        ? `Prima era ${day(appointment.previousStart)}.`
        : 'Il servizio o la durata sono cambiati.',
      change,
    ],
    cancelled_by_shop: [
      'Il negozio ha dovuto disdire questo appuntamento. Puoi sceglierne un altro dall’app, oppure chiamare.',
    ],
    cancelled_by_client: ['L’appuntamento è disdetto: l’orario è di nuovo libero.'],
    reminder: [change, 'I promemoria si spengono dal tuo profilo nell’app.'],
  };
  return compose(to, {
    shop,
    subject: `${SUBJECT[kind]}: ${day(appointment.start)}`,
    highlights: [day(appointment.start), `${appointment.serviceName}, ${formatDuration(minutes)}`],
    paragraphs: paragraphs[kind],
    link: true,
  });
}
