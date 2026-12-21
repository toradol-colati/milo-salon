import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, shadow, spacing } from '@/theme';

import { Button } from './button';
import { InfoIcon, TriangleAlertIcon, type IconComponent } from './icons';
import { AppText } from './text';

type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Vero per le azioni che cancellano qualcosa: il pulsante diventa rosso. */
  destructive?: boolean;
};

type FeedbackContextValue = {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  toast: (message: string) => void;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const TOAST_MS = 3200;

/**
 * Finestre di conferma e messaggi brevi. `Alert` di React Native non esiste
 * nel browser, quindi l'app usa queste su tutte le piattaforme.
 */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(
    null,
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...options, resolve });
      }),
    [],
  );

  const toast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMessage(message);
    toastTimer.current = setTimeout(() => setToastMessage(null), TOAST_MS);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const answer = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };

  return (
    <FeedbackContext.Provider value={{ confirm, toast }}>
      {children}
      {toastMessage ? (
        <View pointerEvents="none" style={[styles.toastLayer, { bottom: insets.bottom + 88 }]}>
          <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.toast}>
            <AppText variant="smallStrong" color={colors.white}>
              {toastMessage}
            </AppText>
          </View>
        </View>
      ) : null}
      <Modal
        animationType="fade"
        transparent
        visible={pending !== null}
        onRequestClose={() => answer(false)}>
        <View style={styles.backdrop}>
          {/* Toccare fuori dalla scheda equivale ad annullare. */}
          <Pressable
            accessibilityLabel="Annulla"
            style={styles.backdropTarget}
            onPress={() => answer(false)}
          />
          <View accessibilityRole="alert" style={styles.dialog}>
            <AppText variant="heading">{pending?.title}</AppText>
            {pending?.message ? <AppText>{pending.message}</AppText> : null}
            <View style={styles.dialogActions}>
              <Button
                label={pending?.confirmLabel ?? ''}
                variant={pending?.destructive ? 'danger' : 'primary'}
                onPress={() => answer(true)}
                testID="dialog-confirm"
              />
              <Button
                label={pending?.cancelLabel ?? 'Annulla'}
                variant="ghost"
                onPress={() => answer(false)}
                testID="dialog-cancel"
              />
            </View>
          </View>
        </View>
      </Modal>
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const value = useContext(FeedbackContext);
  if (value === null) {
    throw new Error('useFeedback va usato dentro FeedbackProvider.');
  }
  return value;
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator color={colors.accent} size="large" />
      {label ? <AppText variant="small">{label}</AppText> : null}
    </View>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon?: IconComponent;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      {Icon ? (
        <View style={styles.emptyIcon}>
          <Icon color={colors.muted} size={26} strokeWidth={1.75} />
        </View>
      ) : null}
      <AppText variant="subheading" style={styles.centerText}>
        {title}
      </AppText>
      {message ? (
        <AppText variant="small" style={styles.centerText}>
          {message}
        </AppText>
      ) : null}
      {action}
    </View>
  );
}

/** Riquadro in evidenza dentro una schermata: un avviso, un errore, una spiegazione. */
export function Notice({
  tone = 'info',
  title,
  children,
  actions,
}: {
  tone?: 'info' | 'warning' | 'danger';
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const tones = {
    info: { background: colors.greenTint, color: colors.green, icon: InfoIcon },
    warning: { background: colors.accentTint, color: colors.accentDark, icon: TriangleAlertIcon },
    danger: { background: colors.dangerTint, color: colors.danger, icon: TriangleAlertIcon },
  }[tone];
  const Icon = tones.icon;
  return (
    <View
      accessibilityRole={tone === 'info' ? undefined : 'alert'}
      style={[styles.notice, { backgroundColor: tones.background }]}>
      <View style={styles.noticeRow}>
        <Icon color={tones.color} size={20} strokeWidth={2} />
        <View style={styles.noticeText}>
          {title ? <AppText variant="bodyStrong" color={tones.color}>{title}</AppText> : null}
          {typeof children === 'string' ? (
            <AppText variant="small" color={colors.ink}>
              {children}
            </AppText>
          ) : (
            children
          )}
        </View>
      </View>
      {actions ? <View style={styles.noticeActions}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toastLayer: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: spacing.lg },
  toast: {
    backgroundColor: colors.inkStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    maxWidth: 480,
    ...shadow,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  backdropTarget: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: radius.md + 4,
    padding: spacing.xl,
    gap: spacing.md,
  },
  dialogActions: { gap: spacing.sm, marginTop: spacing.sm },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.sunken,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  centerText: { textAlign: 'center' },
  notice: { borderRadius: radius.md, padding: spacing.lg, gap: spacing.md },
  noticeRow: { flexDirection: 'row', gap: spacing.md },
  noticeText: { flex: 1, gap: spacing.xs },
  noticeActions: { gap: spacing.sm },
});
