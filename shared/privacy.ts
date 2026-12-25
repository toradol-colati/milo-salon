/**
 * L'informativa per chi si registra, composta con i dati scritti da Milo nelle
 * Impostazioni. Descrive ciò che l'app fa davvero: se cambia il codice (dati
 * raccolti, fornitori, tempi) va cambiata qui, e va cambiata la versione.
 *
 * È una base di lavoro. Il testo e le scelte sono del titolare dei dati, e
 * vanno fatti controllare prima di aprire le prenotazioni (docs/SECURITY.md).
 */
import { AUDIT_RETENTION_DAYS, RESTRICTION_KEEP_DAYS, TRASH_DAYS } from './defaults';

/** Si salva sulla scheda di chi si registra: dice quale testo ha letto. */
export const PRIVACY_VERSION = '2026-12-26';

export type PrivacyInput = {
  shopName: string;
  address: string;
  phone: string;
  legalName?: string;
  vatNumber?: string;
  privacyEmail?: string;
  retentionMonths?: number;
};

export type PrivacySection = { title: string; paragraphs: string[] };

const MISSING = '[da completare]';

function months(value: number | undefined): string {
  if (value === undefined) return MISSING;
  if (value % 12 !== 0) return `${value} mesi`;
  return value === 12 ? '1 anno' : `${value / 12} anni`;
}

export function privacyNotice(input: PrivacyInput): PrivacySection[] {
  const owner = [
    input.legalName || MISSING,
    input.address || MISSING,
    ...(input.vatNumber ? [`partita IVA ${input.vatNumber}`] : []),
  ].join(', ');
  const contact = input.privacyEmail || MISSING;
  return [
    {
      title: 'Chi tiene i tuoi dati',
      paragraphs: [
        `Il titolare del trattamento è ${owner}. Per qualunque richiesta sui tuoi dati scrivi a ${contact}.`,
      ],
    },
    {
      title: 'Quali dati',
      paragraphs: [
        'Quelli che scrivi tu: nome, telefono, email e password. La password non è leggibile: se ne conserva solo un’impronta.',
        'Quelli che nascono usando l’app: gli appuntamenti con giorno, ora e servizio, le disdette, le assenze, e le note che il negozio scrive per ricordarsi come vuoi il taglio.',
        'Quelli tecnici, per la sicurezza dell’accesso: indirizzo IP, tipo di dispositivo, momento del collegamento.',
      ],
    },
    {
      title: 'Perché',
      paragraphs: [
        'Per gestire l’account e gli appuntamenti che prendi, compresi conferme, avvisi e promemoria: è il servizio che chiedi (articolo 6, paragrafo 1, lettera b del GDPR). Senza nome, telefono ed email non si può prenotare dall’app, ma puoi sempre chiamare il negozio.',
        'Per proteggere l’app dagli accessi abusivi e per organizzare il lavoro, per esempio contando le assenze: è un interesse legittimo del negozio (lettera f). Dopo un certo numero di assenze l’app può smettere di accettare le tue prenotazioni e chiederti di telefonare: da lì decide una persona.',
        'Niente pubblicità, niente profilazione, nessun dato venduto o ceduto.',
      ],
    },
    {
      title: 'Per quanto tempo',
      paragraphs: [
        `La scheda e gli appuntamenti si eliminano dopo ${months(input.retentionMonths)} dall’ultimo appuntamento. Una scheda eliminata dal negozio resta recuperabile per ${TRASH_DAYS} giorni, poi viene cancellata.`,
        `Il registro delle modifiche, che non contiene nomi, si conserva ${AUDIT_RETENTION_DAYS} giorni. I dati tecnici di un collegamento si cancellano quando il collegamento scade, al più tardi 90 giorni dopo l’ultimo uso.`,
        'Se cancelli l’account, l’app cancella subito la scheda e tutti gli appuntamenti. Nelle copie di sicurezza possono restare finché la copia non scade.',
        `C’è un’eccezione: se in quel momento potevi prenotare solo telefonando, per troppe assenze o per scelta del negozio, si conservano per ${RESTRICTION_KEEP_DAYS} giorni un’impronta della tua email, il numero di assenze e il blocco. Servono solo a riconoscerti se ti registri di nuovo con la stessa email: è un interesse legittimo del negozio, e puoi opporti scrivendo all’indirizzo qui sopra.`,
      ],
    },
    {
      title: 'Chi altro li tratta',
      paragraphs: [
        'Li vede chi lavora in negozio. Per far funzionare l’app li trattano, per conto del titolare, due fornitori: Convex, che ospita il database, e Resend, che spedisce le email. Hanno sede negli Stati Uniti: il trasferimento avviene con le garanzie previste dal capo V del GDPR, di cui puoi chiedere copia al titolare.',
        'Quando scegli una password, l’app controlla che non sia tra quelle rubate chiedendolo al servizio Have I Been Pwned: riceve solo un frammento dell’impronta, da cui non si risale né alla password né a te.',
      ],
    },
    {
      title: 'Che cosa resta sul tuo dispositivo',
      paragraphs: [
        'Solo ciò che serve a tenerti collegato. Nessun cookie di pubblicità o di statistica.',
      ],
    },
    {
      title: 'I tuoi diritti',
      paragraphs: [
        'Dal tuo profilo puoi correggere i dati, scaricarne una copia, spegnere i promemoria e cancellare l’account. Puoi anche chiedere di limitare il trattamento oppure opporti, scrivendo all’indirizzo qui sopra.',
        'Se pensi che i tuoi dati siano trattati male puoi fare reclamo al Garante per la protezione dei dati personali (garanteprivacy.it).',
      ],
    },
    {
      title: 'Ragazzi',
      paragraphs: [
        'L’account è per chi ha almeno 14 anni. Per i più piccoli prenota un genitore, con il suo account.',
      ],
    },
  ];
}
