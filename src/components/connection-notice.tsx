import { useConvexConnectionState } from 'convex/react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';

import { AppText } from './text';

/** Una caduta di un attimo (app riaperta, cambio di rete) non merita un avviso. */
const DELAY_MS = 3000;

type Notice = 'none' | 'waiting' | 'saving';

const NoticeContext = createContext<Notice>('none');

/**
 * Tiene d'occhio il collegamento col server per tutta l'app, così tutte le
 * schermate mostrano o tolgono l'avviso nello stesso momento.
 */
export function ConnectionNoticeProvider({ children }: { children: ReactNode }) {
  const { isWebSocketConnected, inflightMutations } = useConvexConnectionState();
  const [late, setLate] = useState(false);
  // Tornato il collegamento, la prossima caduta riparte dal suo ritardo.
  if (isWebSocketConnected && late) {
    setLate(false);
  }
  useEffect(() => {
    if (isWebSocketConnected) return;
    const timer = setTimeout(() => setLate(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, [isWebSocketConnected]);

  const notice: Notice =
    isWebSocketConnected || !late ? 'none' : inflightMutations > 0 ? 'saving' : 'waiting';
  return <NoticeContext.Provider value={notice}>{children}</NoticeContext.Provider>;
}

/**
 * Bordo alto di ogni schermata. Di norma è solo lo spazio lasciato all'orologio
 * del telefono; quando il collegamento manca da qualche secondo diventa
 * l'avviso. Senza, un salvataggio che resta in attesa sembrerebbe un blocco
 * dell'app: invece parte da solo appena la rete torna.
 *
 * Sta dentro la schermata e non sopra l'app: così non copre i titoli e si vede
 * anche nei moduli, che su iPhone si aprono sopra tutto il resto.
 */
export function ScreenTop() {
  const insets = useSafeAreaInsets();
  const notice = useContext(NoticeContext);

  if (notice === 'none') {
    return <View style={{ height: insets.top }} />;
  }
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.strip, { paddingTop: insets.top + spacing.xs }]}
      testID="connection-notice">
      <AppText variant="smallStrong" color={colors.accentDark} style={styles.text}>
        {notice === 'saving'
          ? 'Senza connessione: salvo appena torna'
          : 'Senza connessione: riprovo da solo'}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  // Fondo chiaro: l'orologio e la batteria del telefono, scuri, restano leggibili sopra.
  strip: {
    backgroundColor: colors.accentTint,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  text: { textAlign: 'center' },
});
