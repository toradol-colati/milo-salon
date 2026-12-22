import { afterEach, describe, expect, it, vi } from 'vitest';

import { isLeakedPassword, passwordProblem } from './passwords';

/** SHA-1 di "password", come lo chiede Have I Been Pwned: primi 5 caratteri e resto. */
const PREFIX = '5BAA6';
const SUFFIX = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';

function mockService(body: string, ok = true) {
  const fetchMock = vi.fn(async () => new Response(body, { status: ok ? 200 : 503 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('controllo delle password', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('al servizio arrivano solo i primi cinque caratteri dell’impronta', async () => {
    const fetchMock = mockService(`0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${SUFFIX}:52256179\r\n`);
    expect(await isLeakedPassword('password')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${PREFIX}`);
    expect(JSON.stringify(init.headers)).toContain('Add-Padding');
    expect(url).not.toContain(SUFFIX);
  });

  it('una password che non è nell’elenco passa, e le righe di riempimento non contano', async () => {
    mockService(`0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${SUFFIX}:0\r\n`);
    expect(await isLeakedPassword('password')).toBe(false);
  });

  it('se il servizio non risponde la password non viene rifiutata', async () => {
    mockService('', false);
    expect(await isLeakedPassword('password')).toBe(false);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('rete assente');
      }),
    );
    expect(await isLeakedPassword('password')).toBe(false);
  });

  it('spiega in italiano perché una password non va bene', async () => {
    const fetchMock = mockService(`${SUFFIX}:10\r\n`);
    expect(await passwordProblem('corta')).toMatch(/almeno 10 caratteri/);
    expect(await passwordProblem('una-password-lunga')).toMatch(/password di esempio/);
    // Le prime due si fermano prima di chiamare il servizio.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await passwordProblem('password')).toMatch(/almeno 10 caratteri/);
    mockService('ABCDEF:1\r\n');
    expect(await passwordProblem('tre-cavalli-verdi-2026')).toBeNull();
  });

  it('rifiuta una password lunga abbastanza ma già rubata', async () => {
    // Qualunque impronta chieda, il servizio risponde che il resto coincide.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const hash = Array.from(
          new Uint8Array(
            await crypto.subtle.digest('SHA-1', new TextEncoder().encode('password123456')),
          ),
          (byte) => byte.toString(16).padStart(2, '0'),
        )
          .join('')
          .toUpperCase();
        return new Response(`${hash.slice(5)}:7\r\n`);
      }),
    );
    expect(await passwordProblem('password123456')).toMatch(/password rubate/);
  });
});
