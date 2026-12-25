/**
 * Errori previsti dell'applicazione. Il server li lancia dentro un
 * `ConvexError`, l'app li riconosce dal codice e mostra `message` così com'è.
 */
export type AppErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID'
  | 'OVERLAP'
  | 'OUTSIDE_HOURS'
  | 'BLOCKED'
  /** Il numero scritto da Milo è di un cliente con un account: deve dire se è la stessa persona. */
  | 'CONFIRM_CLIENT'
  /** Il cliente deve chiamare il negozio: preavviso scaduto, troppe assenze, prenotazioni chiuse. */
  | 'CALL_SHOP'
  /** Troppe operazioni in poco tempo. */
  | 'TOO_MANY';

export type AppErrorData = { code: AppErrorCode; message: string };

export function isAppErrorData(value: unknown): value is AppErrorData {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AppErrorData).code === 'string' &&
    typeof (value as AppErrorData).message === 'string'
  );
}
