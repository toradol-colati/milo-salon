import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { MINUTE_MS } from '@shared/time';

/**
 * L'istante attuale, arrotondato al minuto. Si aggiorna ogni minuto e quando
 * l'app torna in primo piano (un telefono lasciato in tasca non conta i minuti).
 */
export function useNow(): number {
  const [now, setNow] = useState(() => floorToMinute(Date.now()));

  useEffect(() => {
    const update = () => setNow(floorToMinute(Date.now()));
    let timeout: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timeout = setTimeout(
        () => {
          update();
          schedule();
        },
        MINUTE_MS - (Date.now() % MINUTE_MS) + 50,
      );
    };
    schedule();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearTimeout(timeout);
      subscription.remove();
    };
  }, []);

  return now;
}

function floorToMinute(ms: number): number {
  return ms - (ms % MINUTE_MS);
}
