import { useConvex, type ConvexReactClient } from 'convex/react';
import { getFunctionName, type FunctionReference } from 'convex/server';
import { convexToJson, type Value } from 'convex/values';
import { useEffect } from 'react';

/**
 * Tiene vive per un po' le letture delle schermate appena lasciate.
 *
 * Convex tiene aggiornata una lettura finché una schermata la usa, poi la
 * butta: tornando indietro si ripartirebbe dalle sagome grigie. Qui l'ascolto
 * resta aperto ancora qualche minuto, quindi la risposta è già lì e non è mai
 * vecchia, perché il server continua ad aggiornarla.
 *
 * Contiene dati personali: si svuota quando cambia chi è collegato, e vive
 * solo in memoria. Sul dispositivo non si scrive nulla.
 */
const KEEP_MS = 5 * 60 * 1000;
/** Quante letture si tengono oltre a quelle in uso: ognuna costa al server a ogni modifica. */
const MAX_IDLE = 24;

type Entry = { users: number; stop: () => void; expiry: ReturnType<typeof setTimeout> | null };

const entries = new Map<string, Entry>();

function drop(key: string) {
  const entry = entries.get(key);
  if (entry === undefined) return;
  entries.delete(key);
  if (entry.expiry) clearTimeout(entry.expiry);
  entry.stop();
}

function release(key: string, entry: Entry) {
  // La memoria è stata svuotata nel frattempo: questa voce non c'è più.
  if (entries.get(key) !== entry) return;
  entry.users -= 1;
  if (entry.users > 0) return;
  entry.expiry = setTimeout(() => drop(key), KEEP_MS);
  // Rimessa in fondo: quando sono troppe, le prime a uscire sono le più vecchie.
  entries.delete(key);
  entries.set(key, entry);
  const idle = [...entries].filter(([, candidate]) => candidate.users === 0);
  for (const [oldest] of idle.slice(0, Math.max(0, idle.length - MAX_IDLE))) {
    drop(oldest);
  }
}

function retain(
  client: ConvexReactClient,
  key: string,
  query: FunctionReference<'query'>,
  args: Record<string, Value>,
): () => void {
  let entry = entries.get(key);
  if (entry === undefined) {
    const stop = client.watchQuery(query, args).onUpdate(() => {});
    entry = { users: 0, stop, expiry: null };
    entries.set(key, entry);
  }
  if (entry.expiry) clearTimeout(entry.expiry);
  entry.expiry = null;
  entry.users += 1;
  const held = entry;
  return () => release(key, held);
}

/** Da usare accanto a `useQuery` con gli stessi argomenti. `'skip'` non tiene nulla. */
export function useKeepWarm(query: FunctionReference<'query'>, args: Record<string, Value> | 'skip') {
  const client = useConvex();
  const name = getFunctionName(query);
  const serialized = args === 'skip' ? null : JSON.stringify(convexToJson(args));
  useEffect(() => {
    if (serialized === null || args === 'skip') return;
    return retain(client, `${name}:${serialized}`, query, args);
    // `query` e `args` cambiano a ogni disegno, ma contano solo nome e contenuto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, name, serialized]);
}

/** Dimentica tutto: si chiama quando si esce o cambia l'account. */
export function clearQueryCache() {
  for (const key of [...entries.keys()]) {
    drop(key);
  }
}
