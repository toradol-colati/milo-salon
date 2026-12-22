import betterAuthTest from '@convex-dev/better-auth/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, components, internal } from './_generated/api';
import { emailKey, LOCK_MS, MAX_ATTEMPTS } from './signInGuard';
import { at, FIRST_PAGE, setupShop } from './test.setup';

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
    betterAuthTest.register(shop.t);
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
    const milo = shop.t.withIdentity({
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
