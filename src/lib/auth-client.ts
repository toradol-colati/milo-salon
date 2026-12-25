import { expoClient } from '@better-auth/expo/client';
import { convexClient, crossDomainClient } from '@convex-dev/better-auth/client/plugins';
import { twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { convexSiteUrl } from './config';
import { clearQueryCache } from './query-cache';
import { saveRole } from './role';

/** Lo `scheme` di app.json: con questo nome l'app salva la sessione sul telefono. */
const scheme = (Constants.expoConfig?.scheme as string | undefined) ?? 'milosalon';

/**
 * Accesso con email e password. Su iPhone e Android la sessione sta nel
 * portachiavi del telefono (SecureStore); nel browser passa dal plugin
 * cross-domain, perché l'app e Convex stanno su due domini diversi.
 * I due plugin non possono essere attivi insieme.
 */
export const authClient = createAuthClient({
  baseURL: convexSiteUrl,
  plugins: [
    convexClient(),
    // Verifica in due passaggi: il secondo passo è gestito da src/app/sign-in.tsx.
    twoFactorClient(),
    ...(Platform.OS === 'web'
      ? [crossDomainClient()]
      : [expoClient({ scheme, storagePrefix: scheme, storage: SecureStore })]),
  ],
});

let sessionChanges = 0;

/**
 * Avvolge le operazioni con cui questo dispositivo chiude o cambia la propria
 * sessione: uscita, password nuova, verifica in due passaggi accesa o spenta.
 * Il server chiude la sessione vecchia prima che qui arrivi la risposta, e per
 * un istante sembra che il dispositivo sia stato scollegato da un altro.
 * Finché una di queste operazioni è in corso quel segnale non conta
 * (`useSessionRefusal`). Ogni chiamata nuova che cambia sessione passa da qui.
 */
export async function changingSession<Result>(run: () => Promise<Result>): Promise<Result> {
  sessionChanges += 1;
  try {
    return await run();
  } finally {
    sessionChanges -= 1;
  }
}

export function isChangingSession(): boolean {
  return sessionChanges > 0;
}

/** Esce dall'account su questo dispositivo. Non lancia errori: chi la chiama non deve gestirli. */
export async function signOut(): Promise<void> {
  // Prima di tutto si dimentica ciò che questo account aveva letto.
  clearQueryCache();
  saveRole(null);
  await changingSession(() => authClient.signOut()).catch(() => undefined);
}

export type SessionCheck = 'valid' | 'invalid' | 'unreachable';

/** Chiede a Better Auth se la sessione salvata su questo dispositivo vale ancora. */
export async function checkSession(): Promise<SessionCheck> {
  try {
    const result = await authClient.getSession();
    if (result.error) {
      // Il server ha risposto che la sessione non vale più (password cambiata, scadenza).
      return result.error.status === 401 || result.error.status === 403 ? 'invalid' : 'unreachable';
    }
    return result.data?.session ? 'valid' : 'invalid';
  } catch {
    return 'unreachable';
  }
}

/**
 * Vero quando l'ultima uscita non l'ha chiesta chi usa questo dispositivo: la
 * sessione è stata chiusa da fuori. La schermata di accesso lo spiega.
 */
let endedElsewhere = false;
const endedListeners = new Set<() => void>();

export function setEndedElsewhere(value: boolean) {
  if (endedElsewhere === value) return;
  endedElsewhere = value;
  endedListeners.forEach((listener) => listener());
}

function subscribeEnded(listener: () => void) {
  endedListeners.add(listener);
  return () => {
    endedListeners.delete(listener);
  };
}

const getEndedElsewhere = () => endedElsewhere;

export function useEndedElsewhere(): boolean {
  return useSyncExternalStore(subscribeEnded, getEndedElsewhere, getEndedElsewhere);
}

/**
 * Su iPhone e Android il plugin di Expo riparte dall'ultima sessione salvata
 * sul telefono, così l'app si apre anche quando la rete manca. Nel browser il
 * plugin cross-domain la salva ma all'avvio non la rilegge: senza rete Milo
 * si troverebbe davanti alla schermata di accesso pur essendo già dentro.
 * Qui si fa la stessa cosa del telefono. Riguarda solo ciò che si vede
 * all'avvio: i dati li dà il server, che controlla la sessione a ogni richiesta.
 */
function restoreWebSession() {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  const cached: { user?: { id?: string }; session?: { id?: string; expiresAt?: string } } | null =
    authClient.getSessionData();
  const expiresAt = cached?.session?.expiresAt;
  if (!cached?.user?.id || !cached.session?.id || !expiresAt) return;
  if (new Date(expiresAt).getTime() <= Date.now()) return;
  const session = authClient.$store.atoms.session;
  const current = session.get();
  if (current.data === null) {
    session.set({ ...current, data: cached, error: null });
  }
}

restoreWebSession();
