import { useEffect, useState } from 'react';

/** Il valore, ma solo dopo che è rimasto fermo per `delayMs`: per non cercare a ogni lettera. */
export function useDebounced<Value>(value: Value, delayMs: number): Value {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
