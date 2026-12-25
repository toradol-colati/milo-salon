import { cronJobs } from 'convex/server';

import { internal } from './_generated/api';

/**
 * Pulizie notturne e promemoria. Gli orari sono in UTC: a Roma è notte fonda sia d'inverno
 * sia d'estate. Il minuto lo sceglie Convex.
 */
const crons = cronJobs();

crons.daily('svuota il cestino scaduto', { hourUTC: 2 }, internal.trash.purgeExpired);
crons.daily('accorcia il registro', { hourUTC: 2 }, internal.audit.purge);
crons.daily('dimentica i tentativi di accesso', { hourUTC: 2 }, internal.signInGuard.purge);
crons.daily('toglie collegamenti e codici scaduti', { hourUTC: 2 }, internal.accounts.purgeExpired);
crons.weekly(
  'toglie gli account mai usati',
  { dayOfWeek: 'monday', hourUTC: 2 },
  internal.accounts.purgeUnused,
  {},
);
crons.weekly(
  'mette nel cestino chi non viene da troppo tempo',
  { dayOfWeek: 'monday', hourUTC: 2 },
  internal.clients.expireInactive,
  {},
);
crons.interval('manda i promemoria', { minutes: 15 }, internal.emails.remind);

export default crons;
