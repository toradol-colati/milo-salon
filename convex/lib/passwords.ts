/** Lunghezza minima di una password: vale per l'app e per i comandi di servizio. */
export const MIN_PASSWORD_LENGTH = 10;

/** Password che compaiono come esempio nella documentazione: non devono finire su un account vero. */
const DOCUMENTED_EXAMPLES = ['una-password-lunga'];

const LEAK_CHECK_TIMEOUT_MS = 4000;

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Vero se la password compare negli elenchi di password rubate di Have I Been
 * Pwned. Al servizio arrivano solo i primi 5 caratteri dell'impronta SHA-1,
 * mai la password. Se il servizio non risponde la password si considera buona:
 * un guasto altrui non deve impedire a Milo di cambiarla.
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  const hash = toHex(
    await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password)),
  ).toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LEAK_CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      // Con questa intestazione la risposta ha sempre la stessa lunghezza: chi
      // osserva il traffico non capisce quale gruppo di impronte è stato chiesto.
      headers: { 'Add-Padding': 'true' },
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const lines = (await response.text()).split('\n');
    return lines.some((line) => {
      const [candidate, count] = line.trim().split(':');
      // Le righe di riempimento hanno conteggio zero.
      return candidate === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Il motivo per cui una password non va bene, oppure `null`. */
export async function passwordProblem(password: string): Promise<string | null> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri.`;
  }
  if (DOCUMENTED_EXAMPLES.includes(password)) {
    return 'Questa è la password di esempio delle istruzioni: scegline una tua.';
  }
  if (await isLeakedPassword(password)) {
    return 'Questa password compare in un elenco di password rubate. Scegline un’altra.';
  }
  return null;
}
