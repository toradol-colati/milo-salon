import { expo } from '@better-auth/expo';
import { createClient, type GenericCtx } from '@convex-dev/better-auth';
import { convex, crossDomain } from '@convex-dev/better-auth/plugins';
import { isRunMutationCtx } from '@convex-dev/better-auth/utils';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { betterAuth, type BetterAuthOptions } from 'better-auth/minimal';
import { emailOTP } from 'better-auth/plugins/email-otp';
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

/** Quanto vale un codice ricevuto per email, e quanti errori perdona. */
const CODE_SECONDS = 10 * 60;
const CODE_ATTEMPTS = 5;

/**
 * Rotte di Better Auth che l'app non usa e che aprirebbero strade in più:
 * entrare con il solo codice (salterebbe password e verifica in due
 * passaggi), chiedere se un'email è registrata, i collegamenti da toccare
 * nelle email, il cambio di nome ed email senza password.
 */
const DISABLED_PATHS = [
  '/sign-in/email-otp',
  '/email-otp/send-verification-otp',
  '/email-otp/check-verification-otp',
  '/email-otp/verify-email',
  '/forget-password/email-otp',
  '/verify-email',
  '/send-verification-email',
  '/request-password-reset',
  '/reset-password',
  '/update-user',
  '/change-email',
  '/delete-user/callback',
];

/** Le rotte che fanno partire un codice, e il campo con l'indirizzo che lo riceve. */
const CODE_PATHS: Record<string, string> = {
  '/email-otp/request-password-reset': 'email',
  '/email-otp/request-email-change': 'newEmail',
};

/** Le rotte in cui si sceglie una password nuova, e il campo che la contiene. */
const NEW_PASSWORD_PATHS: Record<string, string> = {
  '/sign-up/email': 'password',
  '/change-password': 'newPassword',
  '/email-otp/reset-password': 'password',
};

/**
 * Le rotte che chiedono la password a chi è già collegato, e il campo che la
 * contiene: un telefono lasciato aperto non basta. Gli errori contano come
 * quelli dell'accesso, altrimenti da una sessione rubata si potrebbero provare
 * password all'infinito. Una rotta nuova che chiede la password va aggiunta qui.
 */
export const CURRENT_PASSWORD_PATHS: Record<string, string> = {
  '/change-password': 'currentPassword',
  '/verify-password': 'password',
  '/delete-user': 'password',
  '/email-otp/request-email-change': 'password',
  '/two-factor/enable': 'password',
  '/two-factor/disable': 'password',
  '/two-factor/generate-backup-codes': 'password',
  '/two-factor/get-totp-uri': 'password',
};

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
  { fromTerminal = false }: { fromTerminal?: boolean } = {},
) => {
  const siteUrl = env.SITE_URL;
  // Le opzioni vengono ricreate a ogni richiesta: questa variabile vive quanto
  // la richiesta e dice se sta cambiando la verifica in due passaggi.
  let twoFactorChanged = false;
  // L'indirizzo di prima, mentre si sta cambiando email.
  let previousEmail: string | null = null;

  return {
    baseURL: process.env.CONVEX_SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: trustedOrigins(siteUrl),
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      // Si entra solo dopo aver dimostrato, con un codice, che l'email è propria.
      // Con questa opzione, inoltre, registrarsi con un indirizzo già usato dà
      // la stessa risposta: da qui non si scopre chi è cliente.
      requireEmailVerification: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      autoSignIn: false,
      // Chi reimposta la password perché gliel'hanno rubata deve buttare fuori tutti.
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        // Chi si sta registrando non ha cambiato nulla: conferma quella appena scelta.
        if (!isRunMutationCtx(ctx) || !user.emailVerified) return;
        await ctx.runMutation(internal.accounts.passwordChanged, {
          userId: user.id,
          email: user.email,
        });
      },
    },
    emailVerification: {
      // Il codice lo chiede l'app con la rotta della password dimenticata.
      sendOnSignUp: false,
    },
    user: {
      deleteUser: {
        enabled: true,
        // Prima la scheda con gli appuntamenti, poi Better Auth toglie l'account.
        beforeDelete: async (user) => {
          if (!isRunMutationCtx(ctx)) return;
          await ctx.runMutation(internal.accounts.eraseCustomer, { userId: user.id });
        },
      },
    },
    disabledPaths: DISABLED_PATHS,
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
      // Se il server non riconosce l'indirizzo di chi chiama, il freno vale per
      // tutti insieme: con i valori di serie (3 tentativi) due clienti che si
      // registrano nello stesso minuto si bloccherebbero a vicenda. Contro chi
      // insiste su un account restano i conteggi per email.
      customRules: {
        '/sign-in/email': { window: 10, max: 10 },
        '/sign-up/email': { window: 60, max: 10 },
        '/email-otp/*': { window: 60, max: 20 },
        // Letture che ogni telefono fa aprendo l'app, e che il server stesso fa
        // per controllare una sessione. Non c'è nulla da indovinare: contarle
        // tutte insieme lascerebbe fuori i clienti nei momenti di punta.
        '/get-session': false,
        '/convex/*': false,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (request) => {
        if (!isRunMutationCtx(ctx)) return;
        const { path, body } = request;

        /**
         * Chi è collegato. Qui la sessione non è ancora stata letta: dal web
         * arriva in un'intestazione che solo `getSession` sa interpretare.
         * Se non c'è si rifiuta subito, senza lasciar proseguire.
         */
        const requireUser = async () => {
          const session = await createAuth(ctx).api.getSession({
            headers: request.headers ?? new Headers(),
          });
          if (session === null) {
            throw new APIError('UNAUTHORIZED', { code: 'UNAUTHENTICATED', message: 'Accedi per continuare.' });
          }
          return session.user;
        };

        /** Conta una password provata su un account e rifiuta se è sospeso. */
        const countAttempt = async (email: string) => {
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
        };

        if (path === '/sign-in/email') {
          const email = bodyText(body, 'email');
          if (email !== null) await countAttempt(email);
          return;
        }

        if (path === '/sign-up/email' && !fromTerminal) {
          const name = bodyText(body, 'name');
          const email = bodyText(body, 'email');
          const image = (body as Record<string, unknown> | undefined)?.image;
          if (
            name === null ||
            name.length > 60 ||
            email === null ||
            email.length > 120 ||
            image !== undefined
          ) {
            throw new APIError('BAD_REQUEST', { code: 'INVALID', message: 'Dati non validi.' });
          }
          const { allowed } = await ctx.runMutation(internal.accounts.signUpAllowed, {});
          if (!allowed) {
            throw new APIError('FORBIDDEN', {
              code: 'SIGN_UP_CLOSED',
              message: 'In questo momento non ci si può registrare.',
            });
          }
        }

        const currentPasswordField = CURRENT_PASSWORD_PATHS[path];
        if (currentPasswordField !== undefined) {
          const user = await requireUser();
          const password = bodyText(body, currentPasswordField);
          if (password === null) {
            throw new APIError('BAD_REQUEST', { code: 'INVALID_PASSWORD', message: 'Serve la password.' });
          }
          await countAttempt(user.email);
          const account = await request.context.internalAdapter.findCredentialAccount(user.id);
          const correct =
            typeof account?.password === 'string' &&
            (await request.context.password.verify({ hash: account.password, password }));
          const key = await emailKey(user.email);
          if (!correct) {
            await ctx.runMutation(internal.signInGuard.failed, { key });
            throw new APIError('BAD_REQUEST', { code: 'INVALID_PASSWORD', message: 'Password sbagliata.' });
          }
          await ctx.runMutation(internal.signInGuard.succeeded, { key });
        }

        if (path === '/email-otp/change-email') {
          previousEmail = (await requireUser()).email;
        }

        const newPasswordField = NEW_PASSWORD_PATHS[path];
        if (newPasswordField !== undefined) {
          const password = bodyText(body, newPasswordField);
          const problem = password === null ? null : await passwordProblem(password);
          if (problem !== null) {
            throw new APIError('BAD_REQUEST', { code: 'PASSWORD_REFUSED', message: problem });
          }
        }

        const codeField = CODE_PATHS[path];
        const codeEmail = codeField === undefined ? null : bodyText(body, codeField);
        if (codeEmail !== null) {
          const { allowed } = await ctx.runMutation(internal.accounts.codeAllowed, {
            key: await emailKey(codeEmail),
          });
          if (!allowed) {
            throw new APIError('TOO_MANY_REQUESTS', {
              code: 'TOO_MANY_CODES',
              message: 'Troppi codici chiesti. Riprova tra un’ora.',
            });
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
            } else if (returned.body?.code === 'EMAIL_NOT_VERIFIED') {
              // La password era giusta: manca solo il codice.
              await ctx.runMutation(internal.signInGuard.succeeded, { key });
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
        const user = request.context.newSession?.user ?? request.context.session?.user;
        if (user === undefined) return;
        const userId = user.id;
        if (signedInWithCode && request.context.newSession) {
          await ctx.runMutation(internal.audit.recordAuth, { userId, action: 'auth.sign_in' });
        } else if (request.path === '/change-password') {
          await ctx.runMutation(internal.accounts.passwordChanged, { userId, email: user.email });
        } else if (request.path === '/email-otp/change-email') {
          const newEmail = bodyText(request.body, 'newEmail');
          if (newEmail !== null) {
            await ctx.runMutation(internal.accounts.emailChanged, {
              userId,
              email: newEmail.trim().toLowerCase(),
              previousEmail: previousEmail ?? undefined,
            });
          }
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
      // Codici a sei cifre per email: registrazione, password dimenticata,
      // cambio di indirizzo. Nel database va solo l'impronta del codice.
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_SECONDS,
        allowedAttempts: CODE_ATTEMPTS,
        storeOTP: 'hashed',
        disableSignUp: true,
        changeEmail: { enabled: true },
        sendVerificationOTP: async ({ email, otp }) => {
          if (!isRunMutationCtx(ctx)) return;
          // In un secondo momento: chi chiede un codice non deve capire dal
          // tempo di risposta se l'indirizzo è registrato.
          await ctx.runMutation(internal.accounts.queueCode, { to: email, code: otp });
        },
      }),
      // La versione web gira su un dominio diverso da quello di Convex.
      ...(siteUrl ? [crossDomain({ siteUrl })] : []),
    ],
  } satisfies BetterAuthOptions;
};

export const createAuth = (ctx: GenericCtx<DataModel>) => betterAuth(createAuthOptions(ctx));
