import { expo } from '@better-auth/expo';
import { createClient, type GenericCtx } from '@convex-dev/better-auth';
import { convex, crossDomain } from '@convex-dev/better-auth/plugins';
import { isRunMutationCtx } from '@convex-dev/better-auth/utils';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { betterAuth, type BetterAuthOptions } from 'better-auth/minimal';
import { twoFactor } from 'better-auth/plugins/two-factor';

import { components, internal } from './_generated/api';
import type { DataModel } from './_generated/dataModel';
import { env } from './_generated/server';
import authConfig from './auth.config';
import { MIN_PASSWORD_LENGTH } from '../shared/defaults';
import { passwordProblem } from './lib/passwords';
import { emailKey } from './signInGuard';

/** Lo `scheme` dichiarato in app.json: è l'origine delle richieste dell'app installata. */
const APP_ORIGIN = 'milosalon://';

/** Il nome che compare nell'app di autenticazione accanto al codice. */
const TWO_FACTOR_ISSUER = 'Milo Salon';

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

function bodyText(body: unknown, field: string): string | null {
  const value = (body as Record<string, unknown> | undefined)?.[field];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export const createAuthOptions = (
  ctx: GenericCtx<DataModel>,
  { allowSignUp = false }: { allowSignUp?: boolean } = {},
) => {
  const siteUrl = env.SITE_URL;
  // Le opzioni vengono ricreate a ogni richiesta: questa variabile vive quanto
  // la richiesta e dice se sta cambiando la verifica in due passaggi.
  let twoFactorChanged = false;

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
      // È un freno per indirizzo IP; quello per account è in signInGuard.ts.
      enabled: true,
      storage: 'database',
    },
    hooks: {
      before: createAuthMiddleware(async (request) => {
        if (!isRunMutationCtx(ctx)) return;
        if (request.path === '/sign-in/email') {
          const email = bodyText(request.body, 'email');
          if (email === null) return;
          const result = await ctx.runMutation(internal.signInGuard.attempt, {
            key: await emailKey(email),
          });
          if (!result.allowed) {
            throw new APIError('TOO_MANY_REQUESTS', {
              code: 'ACCOUNT_LOCKED',
              message: 'Troppi tentativi sbagliati. Riprova più tardi.',
              retryAfterSeconds: Math.ceil(result.retryAfterMs / 1000),
            });
          }
        }
        if (request.path === '/change-password') {
          const password = bodyText(request.body, 'newPassword');
          const problem = password === null ? null : await passwordProblem(password);
          if (problem !== null) {
            throw new APIError('BAD_REQUEST', { code: 'PASSWORD_REFUSED', message: problem });
          }
        }
      }),
      after: createAuthMiddleware(async (request) => {
        if (!isRunMutationCtx(ctx)) return;
        const returned = request.context.returned;
        const failed = isAPIError(returned);

        if (request.path === '/sign-in/email') {
          const email = bodyText(request.body, 'email');
          if (email === null) return;
          const key = await emailKey(email);
          if (failed) {
            if (returned.status === 'UNAUTHORIZED') {
              await ctx.runMutation(internal.signInGuard.failed, { key });
            }
            return;
          }
          await ctx.runMutation(internal.signInGuard.succeeded, { key });
          const user = request.context.newSession?.user as
            | { id: string; twoFactorEnabled?: boolean | null }
            | undefined;
          // Con la verifica in due passaggi l'accesso si completa al secondo passo.
          if (user && !user.twoFactorEnabled) {
            await ctx.runMutation(internal.audit.recordAuth, {
              userId: user.id,
              action: 'auth.sign_in',
            });
          }
          return;
        }
        if (failed) return;

        const signedInWithCode =
          (request.path === '/two-factor/verify-totp' ||
            request.path === '/two-factor/verify-backup-code') &&
          !twoFactorChanged;
        const userId = request.context.newSession?.user.id ?? request.context.session?.user.id;
        if (userId === undefined) return;
        if (signedInWithCode && request.context.newSession) {
          await ctx.runMutation(internal.audit.recordAuth, { userId, action: 'auth.sign_in' });
        } else if (request.path === '/change-password') {
          await ctx.runMutation(internal.audit.recordAuth, { userId, action: 'auth.password' });
        } else if (request.path === '/revoke-other-sessions') {
          await ctx.runMutation(internal.audit.recordAuth, {
            userId,
            action: 'auth.sessions_revoked',
          });
        }
      }),
    },
    databaseHooks: {
      user: {
        update: {
          before: async (data) => {
            twoFactorChanged =
              typeof (data as { twoFactorEnabled?: unknown }).twoFactorEnabled === 'boolean';
          },
          after: async (user) => {
            if (!twoFactorChanged || !isRunMutationCtx(ctx)) return;
            await ctx.runMutation(internal.audit.recordAuth, {
              userId: user.id,
              action: (user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled
                ? 'auth.two_factor_on'
                : 'auth.two_factor_off',
            });
          },
        },
      },
    },
    plugins: [
      expo(),
      convex({ authConfig }),
      // Codice a tempo dell'app di autenticazione, più i codici di riserva.
      // Dopo 5 codici sbagliati di seguito il secondo passo si sospende per
      // 15 minuti: la stessa regola delle password (signInGuard.ts).
      twoFactor({
        issuer: TWO_FACTOR_ISSUER,
        accountLockout: { maxFailedAttempts: 5, durationSeconds: 15 * 60 },
      }),
      // La versione web gira su un dominio diverso da quello di Convex.
      ...(siteUrl ? [crossDomain({ siteUrl })] : []),
    ],
  } satisfies BetterAuthOptions;
};

export const createAuth = (ctx: GenericCtx<DataModel>) => betterAuth(createAuthOptions(ctx));
