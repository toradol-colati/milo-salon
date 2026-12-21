import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { IconButton } from './button';
import { ChevronLeftIcon, XIcon } from './icons';
import { AppText } from './text';

/** Torna alla schermata precedente; se non c'è (pagina aperta da un link), va all'agenda. */
export function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

type HeaderProps = {
  title: string;
  subtitle?: string;
  /** `back` per le schermate di dettaglio, `close` per i moduli, `none` per le schede principali. */
  leading?: 'back' | 'close' | 'none';
  right?: ReactNode;
};

export function ScreenHeader({ title, subtitle, leading = 'back', right }: HeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      {/* Su iPhone i moduli si aprono come foglio sopra uno sfondo scuro: lì l'orologio deve essere chiaro. */}
      {leading === 'close' && Platform.OS === 'ios' ? <StatusBar style="light" /> : null}
      <View style={styles.headerInner}>
        {leading === 'none' ? null : (
          <IconButton
            icon={leading === 'close' ? XIcon : ChevronLeftIcon}
            label={leading === 'close' ? 'Chiudi' : 'Indietro'}
            onPress={goBack}
            style={styles.headerLeading}
          />
        )}
        <View style={styles.headerTitles}>
          <AppText
            accessibilityRole="header"
            variant={leading === 'none' ? 'title' : 'heading'}
            numberOfLines={1}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="small" numberOfLines={1}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {right}
      </View>
    </View>
  );
}

type ScreenProps = {
  header?: ReactNode;
  /** Resta fisso in fondo, sopra la tastiera: di solito il pulsante che salva. */
  footer?: ReactNode;
  children: ReactNode;
  /** `false` per le schermate che gestiscono da sole lo scorrimento (agenda, elenchi). */
  scroll?: boolean;
  /** Le schede principali hanno sotto la barra di navigazione, che occupa già il margine del telefono. */
  bottomInset?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
};

export function Screen({
  header,
  footer,
  children,
  scroll = true,
  bottomInset = true,
  contentStyle,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottom = bottomInset ? insets.bottom : 0;
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      {header}
      {scroll ? (
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: (footer ? 0 : bottom) + spacing.xl },
            contentStyle,
          ]}>
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: bottom + spacing.md }]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Gruppo di contenuti con un titoletto sopra. */
export function Section({
  title,
  action,
  children,
  style,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.section, style]}>
      {title || action ? (
        <View style={styles.sectionHeader}>
          {title ? (
            <AppText accessibilityRole="header" variant="overline" style={styles.flex}>
              {title}
            </AppText>
          ) : (
            <View style={styles.flex} />
          )}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  header: { backgroundColor: colors.background, paddingHorizontal: spacing.lg },
  headerInner: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingBottom: spacing.sm,
  },
  headerLeading: { marginLeft: -spacing.sm },
  headerTitles: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xl,
  },
  footer: {
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  footerInner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.sm },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
});
