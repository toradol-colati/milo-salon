import { hashPassword } from 'better-auth/crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, components, internal } from './_generated/api';
import { createAuth, CURRENT_PASSWORD_PATHS } from './auth';
import { emailKey, LOCK_MS, MAX_ATTEMPTS } from './signInGuard';
import { at, FIRST_PAGE, setupShop, signIn } from './test.setup';

type Shop = Awaited<ReturnType<typeof setupShop>>;

const MINUTE = 60 * 1000;

async function attempt(shop: Shop, key: string) {
  return await shop.t.mutation(internal.signInGuard.attempt, { key });
}

/** Quanti minuti di attesa chiede il server a un indirizzo sospeso. */
async function waitAsked(shop: Shop, key: string) {
  const result = await attempt(shop, key);
  if (result.allowed) throw new Error('Il tentativo doveva essere rifiutato.');
  // Nei test l'orologio di una transazione può essere avanti di qualche millisecondo.
  return Math.round(result.retryAfterMs / MINUTE);
}

/** Un tentativo con la password sbagliata, come lo vede il server. */
async function wrongPassword(shop: Shop, key: string) {
  const result = await attempt(shop, key);
  if (result.allowed) await shop.t.mutation(internal.signInGuard.failed, { key });
  return result.allowed;
}

describe('sospensione dopo troppe password sbagliate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(at('2026-12-18', 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('l’impronta non dipende da maiuscole e spazi, e non contiene l’indirizzo', async () => {
    const key = await emailKey(' Milo@Example.com ');
    expect(key).toBe(await emailKey('milo@example.com'));
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toBe(await emailKey('altro@example.com'));
  });

  it('concede cinque tentativi, poi sospende per un quarto d’ora', async () => {
    const shop = await setupShop();
    const key = await emailKey('milo@example.com');
    for (let index = 0; index < MAX_ATTEMPTS; index++) {
      expect(await wrongPassword(shop, key)).toBe(true);
    }
    expect(await waitAsked(shop, key)).toBe(15);
    vi.setSystemTime(Date.now() + 10 * MINUTE);
    expect(await waitAsked(shop, key)).toBe(5);
    // Un altro indirizzo non è toccato.
    expect(await wrongPassword(shop, await emailKey('altro@example.com'))).toBe(true);
    // Passata la sospensione si ricomincia da capo.
    vi.setSystemTime(Date.now() + 5 * MINUTE + 1000);
    for (let index = 0; index < MAX_ATTEMPTS; index++) {
      expect(await wrongPassword(shop, key)).toBe(true);
    }
    expect((await attempt(shop, key)).allowed).toBe(false);
  });

  it('richieste in parallelo non provano più password del consentito', async () => {
    const shop = await setupShop();
    const key = await emailKey('milo@example.com');
    const results = await Promise.all(Array.from({ length: 12 }, () => attempt(shop, key)));
    expect(results.filter((result) => result.allowed)).toHaveLength(MAX_ATTEMPTS);
  });

  it('la password giusta azzera il conteggio, anche all’ultimo tentativo', async () => {
    const shop = await setupShop();
    const key = await emailKey('milo@example.com');
    for (let index = 0; index < MAX_ATTEMPTS - 1; index++) {
      await wrongPassword(shop, key);
    }
    expect((await attempt(shop, key)).allowed).toBe(true);
    await shop.t.mutation(internal.signInGuard.succeeded, { key });
    for (let index = 0; index < MAX_ATTEMPTS; index++) {
      expect(await wrongPassword(shop, key)).toBe(true);
    }
  });

  it('gli errori lontani nel tempo non si sommano', async () => {
    const shop = await setupShop();
    const key = await emailKey('milo@example.com');
    for (let round = 0; round < 3; round++) {
      for (let index = 0; index < MAX_ATTEMPTS - 1; index++) {
        expect(await wrongPassword(shop, key)).toBe(true);
      }
      vi.setSystemTime(Date.now() + LOCK_MS + 1000);
    }
  });

  it('setup:setPassword toglie la sospensione', async () => {
    const shop = await setupShop();
    const key = await emailKey('milo@example.com');
    for (let index = 0; index < MAX_ATTEMPTS; index++) {
      await wrongPassword(shop, key);
    }
    await shop.t.mutation(internal.signInGuard.unlock, { email: 'Milo@example.com' });
    expect((await attempt(shop, key)).allowed).toBe(true);
  });

  it('la sospensione di un account del negozio finisce nel registro, una volta sola', async () => {
    const shop = await setupShop();
    // L'account di Milo così come lo conserva Better Auth, e la sua abilitazione.
    await shop.t.run(async (ctx) => {
      const user: { _id: string } = await ctx.runMutation(components.betterAuth.adapter.create, {
        input: {
          model: 'user',
          data: {
            name: 'Milo',
            email: 'milo@example.com',
            emailVerified: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
        },
      });
      const staff = await ctx.db.query('staff').first();
      await ctx.db.patch('staff', staff!._id, { userId: user._id });
    });
    const milo = await signIn(shop.t, {
      subject: await shop.t.run(async (ctx) => (await ctx.db.query('staff').first())!.userId),
    });
    const locks = async () =>
      (await milo.query(api.audit.list, { paginationOpts: FIRST_PAGE })).page.filter((entry) =>
        entry.text.includes('sospeso'),
      );

    const key = await emailKey('milo@example.com');
    for (let index = 0; index < MAX_ATTEMPTS - 1; index++) {
      await wrongPassword(shop, key);
    }
    await shop.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await locks()).toEqual([]);

    await wrongPassword(shop, key);
    await shop.t.mutation(internal.signInGuard.failed, { key });
    await shop.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await locks()).toMatchObject([
      {
        actor: 'Sistema',
        text: 'Accesso all’account di Milo sospeso per 15 minuti: troppe password sbagliate',
      },
    ]);

    // Un indirizzo che non è di nessuno viene sospeso lo stesso, ma il registro non lo nomina.
    const unknown = await emailKey('nessuno@example.com');
    for (let index = 0; index < MAX_ATTEMPTS; index++) {
      await wrongPassword(shop, unknown);
    }
    await shop.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await attempt(shop, unknown)).allowed).toBe(false);
    expect(await locks()).toHaveLength(1);
  });

  it('le righe ferme da un giorno vengono dimenticate', async () => {
    const shop = await setupShop();
    await wrongPassword(shop, await emailKey('vecchio@example.com'));
    vi.setSystemTime(Date.now() + 23 * 60 * MINUTE);
    await wrongPassword(shop, await emailKey('recente@example.com'));
    vi.setSystemTime(Date.now() + 2 * 60 * MINUTE);
    await shop.t.mutation(internal.signInGuard.purge, {});
    const rows = await shop.t.run(async (ctx) => await ctx.db.query('signInFailures').collect());
    expect(rows.map((row) => row.key)).toEqual([await emailKey('recente@example.com')]);
  });
});

describe('la password chiesta a chi è già collegato', () => {
  const PASSWORD = 'tre-cavalli-verdi-2026';
  const WRONG = 'non-è-questa-qui';
  const EMAIL = 'anna@example.com';
  const APP = 'https://app.example.com';

  beforeEach(() => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'segreto-di-prova-lungo-abbastanza-per-i-test');
    vi.stubEnv('CONVEX_SITE_URL', 'https://prova.convex.site');
    vi.stubEnv('SITE_URL', APP);
    // Have I Been Pwned: nessuna password risulta rubata.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('')));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** Un account vero, collegato passando dalle rotte di Better Auth come fa l'app. */
  async function signedIn() {
    const { t } = await setupShop();
    const hash = await hashPassword(PASSWORD);
    await t.run(async (ctx) => {
      const now = Date.now();
      const times = { createdAt: now, updatedAt: now };
      const user: { _id: string } = await ctx.runMutation(components.betterAuth.adapter.create, {
        input: { model: 'user', data: { name: 'Anna', email: EMAIL, emailVerified: true, ...times } },
      });
      await ctx.runMutation(components.betterAuth.adapter.create, {
        input: {
          model: 'account',
          data: {
            userId: user._id,
            accountId: user._id,
            providerId: 'credential',
            password: hash,
            ...times,
          },
        },
      });
    });
    let calls = 0;
    const send = (path: string, body: object, cookie = '') =>
      t.fetch(`/api/auth${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: APP,
          'Better-Auth-Cookie': cookie,
          // Un indirizzo inventato ogni volta: il freno per IP non deve entrarci.
          'X-Forwarded-For': `10.0.0.${++calls}`,
        },
        body: JSON.stringify(body),
      });
    const response = await send('/sign-in/email', { email: EMAIL, password: PASSWORD });
    expect(response.status).toBe(200);
    const cookie = (response.headers.get('set-better-auth-cookie') ?? '')
      .split(/,(?=[^;]+?=)/)
      .map((item) => item.split(';')[0].trim())
      .join('; ');
    return async (path: string, body: object) => {
      const result = await send(path, body, cookie);
      const { code } = ((await result.json()) ?? {}) as { code?: string };
      return { status: result.status, code };
    };
  }

  const change = (currentPassword: string, newPassword = 'quattro-gatti-blu-2026') =>
    ['/change-password', { currentPassword, newPassword }] as const;

  it('dopo cinque errori, su qualunque rotta, sospende anche la password giusta', async () => {
    const send = await signedIn();
    const wrong = [
      change(WRONG),
      ['/two-factor/enable', { password: WRONG }],
      ['/two-factor/disable', { password: WRONG }],
      ['/two-factor/generate-backup-codes', { password: WRONG }],
      ['/two-factor/get-totp-uri', { password: WRONG }],
    ] as const;
    expect(wrong).toHaveLength(MAX_ATTEMPTS);
    for (const [path, body] of wrong) {
      expect(await send(path, body)).toEqual({ status: 400, code: 'INVALID_PASSWORD' });
    }
    expect(await send(...change(PASSWORD))).toEqual({ status: 429, code: 'ACCOUNT_LOCKED' });
    for (const path of ['/two-factor/disable', '/verify-password', '/delete-user']) {
      expect(await send(path, { password: PASSWORD })).toEqual({ status: 429, code: 'ACCOUNT_LOCKED' });
    }
    // È lo stesso conteggio dell'accesso.
    expect((await send('/sign-in/email', { email: EMAIL, password: PASSWORD })).code).toBe('ACCOUNT_LOCKED');
  });

  it('con la password giusta funziona come prima, e gli errori si azzerano', async () => {
    const send = await signedIn();
    for (let index = 1; index < MAX_ATTEMPTS; index++) await send(...change(WRONG));
    expect((await send('/two-factor/enable', { password: PASSWORD })).status).toBe(200);
    for (let index = 1; index < MAX_ATTEMPTS; index++) await send(...change(WRONG));
    expect((await send(...change(PASSWORD))).status).toBe(200);
  });

  it('ogni rotta di Better Auth che chiede la password è contata oppure spenta', async () => {
    // Se un aggiornamento ne aggiunge una, questo test fallisce finché non la si considera.
    const known = new Set([
      ...Object.keys(CURRENT_PASSWORD_PATHS),
      // Qui la password è quella con cui si entra, o una nuova.
      '/sign-in/email',
      '/sign-up/email',
      '/email-otp/reset-password',
      '/reset-password',
    ]);
    const asking = Object.values(createAuth({} as Parameters<typeof createAuth>[0]).api)
      .map((endpoint) => endpoint as { path?: string; options?: { body?: { shape?: object } } })
      .filter(({ options }) =>
        Object.keys(options?.body?.shape ?? {}).some((field) => /password/i.test(field)),
      )
      .map(({ path }) => path)
      .filter((path): path is string => path !== undefined);
    expect(asking).toContain('/change-password');
    expect(asking.filter((path) => !known.has(path))).toEqual([]);
  });
});
