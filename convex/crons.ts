import { cronJobs } from 'convex/server';

import { internal } from './_generated/api';

/**
 * Pulizie notturne. Gli orari sono in UTC: a Roma è notte fonda sia d'inverno
 * sia d'estate. Il minuto lo sceglie Convex.
 */
const crons = cronJobs();

crons.daily('svuota il cestino scaduto', { hourUTC: 2 }, internal.trash.purgeExpired);
crons.daily('accorcia il registro', { hourUTC: 2 }, internal.audit.purge);
crons.daily('dimentica i tentativi di accesso', { hourUTC: 2 }, internal.signInGuard.purge);

export default crons;
