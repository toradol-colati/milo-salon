import { expoClient } from '@better-auth/expo/client';
import { convexClient, crossDomainClient } from '@convex-dev/better-auth/client/plugins';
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
    ...(Platform.OS === 'web'
      ? [crossDomainClient()]
      : [expoClient({ scheme, storagePrefix: scheme, storage: SecureStore })]),
  ],
});
