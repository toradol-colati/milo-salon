import { expo } from '@better-auth/expo';
import { createClient, type GenericCtx } from '@convex-dev/better-auth';
import { convex, crossDomain } from '@convex-dev/better-auth/plugins';
import { betterAuth, type BetterAuthOptions } from 'better-auth/minimal';

import { components } from './_generated/api';
import type { DataModel } from './_generated/dataModel';
import { env } from './_generated/server';
import authConfig from './auth.config';

/** Lo `scheme` dichiarato in app.json: è l'origine delle richieste dell'app installata. */
const APP_ORIGIN = 'milosalon://';

export const MIN_PASSWORD_LENGTH = 10;

export const authComponent = createClient<DataModel>(components.betterAuth);

function trustedOrigins(siteUrl: string | undefined): string[] {
  const origins = [APP_ORIGIN];
  // Indirizzo della versione web, se esiste. Va scritto esatto, senza caratteri jolly.
  if (siteUrl) {
    origins.push(siteUrl);
  }
  // Expo Go usa indirizzi `exp://…` che cambiano a ogni rete: si accettano solo
  // sui deployment di sviluppo, dove questa variabile è impostata a mano.
  if (env.ALLOW_EXPO_GO === 'true') {
    origins.push('exp://', 'exp://**');
  }
  return origins;
}

export const createAuthOptions = (
  ctx: GenericCtx<DataModel>,
  { allowSignUp = false }: { allowSignUp?: boolean } = {},
) => {
  const siteUrl = env.SITE_URL;
  return {
    baseURL: process.env.CONVEX_SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: trustedOrigins(siteUrl),
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      // Nessuno si registra da solo: gli account di chi lavora in negozio si
      // creano con `npx convex run setup:createAdmin` (vedi convex/setup.ts).
      disableSignUp: !allowSignUp,
      // Creare un account da terminale non deve aprire una sessione.
      autoSignIn: false,
    },
    session: {
      // Milo usa il suo telefono: resta collegato a lungo.
      expiresIn: 60 * 60 * 24 * 90,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      // Su Convex non esiste NODE_ENV=production, quindi va acceso a mano.
      enabled: true,
      storage: 'database',
    },
    plugins: [
      expo(),
      convex({ authConfig }),
      // La versione web gira su un dominio diverso da quello di Convex.
      ...(siteUrl ? [crossDomain({ siteUrl })] : []),
    ],
  } satisfies BetterAuthOptions;
};

export const createAuth = (ctx: GenericCtx<DataModel>) => betterAuth(createAuthOptions(ctx));
