import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Quali schermate spettano a chi è collegato, ricordato sul dispositivo: così
 * all'avvio l'app mostra subito quelle giuste, senza aspettare la risposta del
 * server. È solo un ricordo per disegnare prima: i dati li dà il server, che
 * controlla a ogni richiesta.
 */
export type Role = 'staff' | 'customer';

const KEY = 'milosalon_role';

export function readRole(): Role | null {
  try {
    const value = Platform.OS === 'web' ? localStorage.getItem(KEY) : SecureStore.getItem(KEY);
    return value === 'staff' || value === 'customer' ? value : null;
  } catch {
    return null;
  }
}

export function saveRole(role: Role | null) {
  try {
    if (Platform.OS === 'web') {
      if (role === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, role);
    } else if (role === null) {
      void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
    } else {
      SecureStore.setItem(KEY, role);
    }
  } catch {
    // Senza memoria sul dispositivo si aspetta il server, come al primo accesso.
  }
}

/** Dove porta «Indietro» quando sotto non c'è nulla: dipende da chi è collegato. */
let home: '/' | '/customer' | '/welcome' = '/welcome';

export function setHome(role: Role | null) {
  home = role === 'staff' ? '/' : role === 'customer' ? '/customer' : '/welcome';
}

export function homePath() {
  return home;
}
