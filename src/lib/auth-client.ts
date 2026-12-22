import { expoClient } from '@better-auth/expo/client';
import { convexClient, crossDomainClient } from '@convex-dev/better-auth/client/plugins';
import { twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { convexSiteUrl } from './config';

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
