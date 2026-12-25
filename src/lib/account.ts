import { authClient, changingSession, signOut } from './auth-client';
import type { AuthFailure } from './errors';

/**
 * Le operazioni sull'account che passano da un codice ricevuto per email.
 * Restituiscono l'errore da mostrare con `describeAuthError`, oppure `null`.
 */
type Outcome = Promise<AuthFailure | null>;

/** Nessuna risposta dal server: `describeAuthError` lo spiega come mancanza di connessione. */
const UNREACHABLE: AuthFailure = {};

async function post(path: string, body: Record<string, unknown>): Outcome {
  try {
    const { error } = await authClient.$fetch(path, { method: 'POST', body });
    return (error as AuthFailure | null) ?? null;
  } catch {
    return UNREACHABLE;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Crea l'account, ancora da confermare, e fa partire il codice. */
export async function signUp(input: { name: string; email: string; password: string }): Outcome {
  return (await post('/sign-up/email', input)) ?? (await requestCode(input.email));
}

/** Manda un codice a quell'indirizzo, se è di qualcuno. La risposta è la stessa in ogni caso. */
export function requestCode(email: string): Outcome {
  return post('/email-otp/request-password-reset', { email });
}

/**
 * Con il codice giusto l'email è confermata e la password diventa quella
 * scritta adesso. Serve sia a chi si registra sia a chi l'ha dimenticata: chi
 * avesse creato prima un account con l'email di un altro perde ogni accesso.
 */
export function confirmCode(input: { email: string; otp: string; password: string }): Outcome {
  return post('/email-otp/reset-password', input);
}

/** Entra con email e password. `second-step`: serve ancora il codice dell'app di autenticazione. */
export async function signIn(
  email: string,
  password: string,
): Promise<{ failure: AuthFailure | null; next: 'done' | 'second-step' }> {
  try {
    const result = await authClient.signIn.email({ email, password });
    if (result.error) return { failure: result.error, next: 'done' };
    const secondStep = (result.data as { twoFactorRedirect?: boolean }).twoFactorRedirect === true;
    return { failure: null, next: secondStep ? 'second-step' : 'done' };
  } catch {
    return { failure: UNREACHABLE, next: 'done' };
  }
}

export function requestEmailChange(input: { newEmail: string; password: string }): Outcome {
  return post('/email-otp/request-email-change', input);
}

export function confirmEmailChange(input: { newEmail: string; otp: string }): Outcome {
  return changingSession(() => post('/email-otp/change-email', input));
}

/** Cancella l'account e tutti i dati. Riuscita l'operazione, il dispositivo esce. */
export async function deleteAccount(password: string): Outcome {
  return await changingSession(async () => {
    const failure = await post('/delete-user', { password });
    if (failure === null) await signOut();
    return failure;
  });
}
