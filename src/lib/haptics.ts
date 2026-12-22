import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Le vibrazioni brevi con cui il telefono conferma un gesto. Sono poche e
 * leggere: una per tipo di evento. Nel browser non fanno nulla, e un telefono
 * che non le supporta (o le ha spente) non deve mai far fallire un'azione.
 */
function run(effect: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  effect().catch(() => {
    // Il telefono non vibra: non è un errore dell'app.
  });
}

export const haptics = {
  /** Un tocco che avvia qualcosa: i pulsanti principali. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Una scelta tra più voci: scheda in basso, giorno, selettore. */
  select: () => run(() => Haptics.selectionAsync()),
  /** Una pressione lunga è stata riconosciuta. */
  hold: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** Salvato. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Qualcosa chiede attenzione prima di proseguire. */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** Non riuscito. */
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
