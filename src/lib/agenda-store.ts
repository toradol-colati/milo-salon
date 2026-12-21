import { useSyncExternalStore } from 'react';

import { dateKeyOf, type DateKey } from '@shared/time';

export type AgendaView = 'day' | 'week';

type AgendaState = { dateKey: DateKey; view: AgendaView };

/**
 * Giorno e vista mostrati dall'agenda. Sta fuori dal componente perché anche
 * altre schermate lo cambiano: salvato un appuntamento per giovedì, l'agenda
 * si apre su giovedì.
 */
let state: AgendaState = { dateKey: dateKeyOf(Date.now()), view: 'day' };
const listeners = new Set<() => void>();

function setState(next: Partial<AgendaState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getState = () => state;

export function useAgendaState(): AgendaState {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function showAgendaDate(dateKey: DateKey, view?: AgendaView) {
  setState(view === undefined ? { dateKey } : { dateKey, view });
}

export function setAgendaView(view: AgendaView) {
  setState({ view });
}
