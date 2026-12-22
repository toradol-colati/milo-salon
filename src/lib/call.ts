import { Linking } from 'react-native';

/**
 * Apre il telefono sul numero indicato. Risponde `false` dove non si può
 * telefonare (un tablet senza SIM, il simulatore): non è un errore dell'app.
 */
export async function callPhone(phone: string): Promise<boolean> {
  try {
    await Linking.openURL(`tel:${phone}`);
    return true;
  } catch {
    return false;
  }
}
