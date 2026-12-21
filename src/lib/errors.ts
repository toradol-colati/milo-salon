import { ConvexError } from 'convex/values';

import { isAppErrorData, type AppErrorCode } from '@shared/errors';

export type Failure = {
  /** Presente solo per gli errori previsti dall'app (orario occupato, dato non valido…). */
  code?: AppErrorCode;
  /** Testo in italiano da mostrare così com'è. */
  message: string;
};

/** Traduce qualunque errore in un messaggio che si può mostrare a Milo. */
export function describeError(error: unknown): Failure {
  if (error instanceof ConvexError && isAppErrorData(error.data)) {
    return { code: error.data.code, message: error.data.message };
  }
  return { message: 'Operazione non riuscita. Controlla la connessione e riprova.' };
}
