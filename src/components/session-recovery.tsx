import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';

import {
  checkSession,
  isChangingSession,
  setEndedElsewhere,
  signOut,
} from '@/lib/auth-client';
import { colors, spacing } from '@/theme';

import { Button } from './button';
import { AppText } from './text';

/** Dopo quanto un collegamento che non riparte smette di essere "un attimo". */
const GRACE_MS = 4000;
const RETRY_MS = 6000;

/** Ogni quanto si ricontrolla, finché il server continua a non riconoscere la sessione. */
const REFUSAL_RETRY_MS = 2000;
/** Dopo quante risposte «la sessione vale» di fila si rifà il collegamento a Convex. */
const REFUSAL_RECONNECT_AFTER = 3;

/**
 * Il server ha smesso di riconoscere la sessione mentre l'app era aperta:
 * questo dispositivo è stato scollegato da un altro, oppure la password è
 * stata reimpostata. Si chiede conferma a Better Auth e, se è così, la
 * sessione si chiude anche qui: l'app torna subito alla schermata di accesso.
 */
export function useSessionRefusal(refused: boolean, onReconnect: () => void) {
  const reconnect = useEffectEvent(onReconnect);
  useEffect(() => {
    if (!refused) return;
    let active = true;
    let stillValid = 0;
    const verify = async () => {
      // È questo dispositivo che sta cambiando sessione, non un altro che lo scollega.
      if (isChangingSession()) return;
      const outcome = await checkSession();
      if (!active || isChangingSession()) return;
      if (outcome === 'invalid') {
        setEndedElsewhere(true);
        await signOut();
      } else if (outcome === 'valid') {
        // La sessione vale ma Convex ne sta ancora usando una vecchia: di
        // norma si aggiorna da solo, altrimenti si rifà il collegamento.
        stillValid += 1;
        if (stillValid >= REFUSAL_RECONNECT_AFTER) {
          stillValid = 0;
          reconnect();
        }
      }
    };
    void verify();
    const retry = setInterval(() => void verify(), REFUSAL_RETRY_MS);
    return () => {
      active = false;
      clearInterval(retry);
    };
  }, [refused]);
}

/**
 * Rimedia a una sessione rimasta a metà: salvata sul dispositivo ma non più
 * collegata a Convex. Succede se la rete manca nel momento in cui il
 * collegamento va rinnovato. Invece di buttare fuori Milo, l'app aspetta che
 * la rete torni e si ricollega da sola; se invece la sessione non vale più,
 * la chiude e torna alla schermata di accesso.
 */
export function SessionRecovery({
  stalled,
  onReconnect,
}: {
  stalled: boolean;
  onReconnect: () => void;
}) {
  // Montato solo mentre il collegamento è fermo: ogni episodio riparte da zero.
  return stalled ? <Recovery onReconnect={onReconnect} /> : null;
}

function Recovery({ onReconnect }: { onReconnect: () => void }) {
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const busy = useRef(false);

  async function recover() {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    try {
      const outcome = await checkSession();
      if (outcome === 'valid') {
        onReconnect();
      } else if (outcome === 'invalid') {
        await signOut();
      }
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }

  const onGraceElapsed = useEffectEvent(() => {
    setVisible(true);
    void recover();
  });
  const onRetry = useEffectEvent(() => void recover());

  useEffect(() => {
    const grace = setTimeout(onGraceElapsed, GRACE_MS);
    const retry = setInterval(onRetry, GRACE_MS + RETRY_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') onRetry();
    });
    return () => {
      clearTimeout(grace);
      clearInterval(retry);
      subscription.remove();
    };
  }, []);

  if (!visible) return null;
  return (
    <View accessibilityRole="alert" style={styles.overlay}>
      <ActivityIndicator color={colors.accent} size="large" />
      <AppText variant="heading" style={styles.center}>
        Mi sto ricollegando
      </AppText>
      <AppText style={styles.center}>
        Sembra che manchi la connessione. Appena torna, l’agenda riparte da sola: non serve
        rifare l’accesso.
      </AppText>
      <View style={styles.actions}>
        <Button label="Riprova adesso" loading={checking} onPress={() => void recover()} />
        <Button
          label="Esci dall’account"
          variant="ghost"
          onPress={() => void signOut()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    gap: spacing.md,
  },
  center: { textAlign: 'center', maxWidth: 420 },
  actions: { gap: spacing.sm, marginTop: spacing.md, minWidth: 240 },
});
