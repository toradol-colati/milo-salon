import { ConvexError } from 'convex/values';

import { isAppErrorData, type AppErrorCode } from '@shared/errors';

import { haptics } from './haptics';

export type Failure = {
  /** Presente solo per gli errori previsti dall'app (orario occupato, dato non valido…). */
  code?: AppErrorCode;
  /** Testo in italiano da mostrare così com'è. */
  message: string;
};

/** Traduce qualunque errore in un messaggio che si può mostrare. */
export function describeError(error: unknown): Failure {
  if (error instanceof ConvexError && isAppErrorData(error.data)) {
    return { code: error.data.code, message: error.data.message };
  }
  return { message: 'Operazione non riuscita. Controlla la connessione e riprova.' };
}

/** Come `describeError`, e in più il telefono fa sentire che qualcosa non è riuscito. */
export function reportError(error: unknown): Failure {
  haptics.error();
  return describeError(error);
}

/** Ciò che Better Auth restituisce quando un'operazione sull'account non riesce. */
export type AuthFailure = {
  status?: number;
  code?: string;
  message?: string;
  retryAfterSeconds?: number;
};

function minutes(seconds: number | undefined): string {
  const value = Math.max(1, Math.ceil((seconds ?? 15 * 60) / 60));
  return value === 1 ? '1 minuto' : `${value} minuti`;
}

/**
 * Il messaggio da mostrare per un errore di accesso, password o verifica in
 * due passaggi. I testi che il server scrive già in italiano passano così
 * come sono; gli altri si riconoscono dal codice.
 */
export function describeAuthError(error: AuthFailure | null | undefined): string {
  switch (error?.code) {
    case 'ACCOUNT_LOCKED':
      return `Troppe password sbagliate. Per sicurezza l’accesso con questa email è sospeso: riprova tra ${minutes(error.retryAfterSeconds)}.`;
    case 'ACCOUNT_TEMPORARILY_LOCKED':
      return 'Troppi codici sbagliati. Per sicurezza la verifica è sospesa: riprova tra 15 minuti.';
    case 'PASSWORD_REFUSED':
      return error.message ?? 'Questa password non va bene: scegline un’altra.';
    case 'INVALID_EMAIL':
      return 'L’indirizzo email non sembra valido.';
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Email o password non corretti.';
    case 'INVALID_PASSWORD':
      return 'La password non è corretta.';
    case 'PASSWORD_TOO_SHORT':
      return 'La password nuova è troppo corta.';
    case 'INVALID_OTP':
      return 'Codice non corretto. Controlla l’ultima email che ti è arrivata.';
    case 'OTP_EXPIRED':
      return 'Il codice è scaduto: fattene mandare un altro.';
    case 'TOO_MANY_ATTEMPTS':
      return 'Troppi codici sbagliati: fattene mandare un altro.';
    case 'TOO_MANY_CODES':
      return 'Hai chiesto troppi codici. Riprova tra un’ora.';
    case 'SIGN_UP_CLOSED':
      return 'In questo momento non ci si può registrare. Per prenotare chiama il negozio.';
    case 'EMAIL_NOT_VERIFIED':
      return 'Questa email va ancora confermata con il codice.';
    case 'INVALID_CODE':
      return 'Codice non corretto. Controlla che sia quello di Milo Salon e riprova.';
    case 'INVALID_BACKUP_CODE':
      return 'Codice di riserva non valido, oppure già usato.';
    case 'INVALID_TWO_FACTOR_COOKIE':
      return 'È passato troppo tempo: ricomincia dall’email e dalla password.';
  }
  if (error?.status === 429) return 'Troppi tentativi. Aspetta qualche secondo e riprova.';
  if (error?.status === 401 || error?.status === 403) return 'Email o password non corretti.';
  return 'Non riesco a raggiungere il server. Controlla la connessione e riprova.';
}
