import { useEffect, useRef, useState } from 'react';

/** Il valore, ma solo dopo che è rimasto fermo per `delayMs`: per non cercare a ogni lettera. */
export function useDebounced<Value>(value: Value, delayMs: number): Value {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Per i salvataggi: mentre un'azione è in corso, un secondo tocco non ne
 * avvia un'altra. Lo stato da solo non basta, perché due tocchi possono
 * arrivare prima che lo schermo si aggiorni.
 */
export function useBusy(): [boolean, (action: () => Promise<void>) => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return [busy, run];
}
