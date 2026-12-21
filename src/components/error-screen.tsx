import { router, type ErrorBoundaryProps } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/lib/errors';
import { colors, spacing } from '@/theme';

import { Button } from './button';
import { TriangleAlertIcon } from './icons';
import { AppText } from './text';

/** Mostrata quando una schermata va in errore: mai una pagina bianca. */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const failure = describeError(error);
  return (
    <View style={styles.container}>
      <TriangleAlertIcon color={colors.accentText} size={36} strokeWidth={1.75} />
      <AppText variant="heading" style={styles.center}>
        Qualcosa è andato storto
      </AppText>
      <AppText style={styles.center}>
        {failure.code ? failure.message : 'L’app non è riuscita a mostrare questa schermata.'}
      </AppText>
      <View style={styles.actions}>
        <Button label="Riprova" onPress={() => void retry()} />
        <Button
          label="Torna all’agenda"
          variant="ghost"
          onPress={() => {
            router.replace('/');
            void retry();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    gap: spacing.md,
  },
  center: { textAlign: 'center', maxWidth: 420 },
  actions: { gap: spacing.sm, marginTop: spacing.md, minWidth: 220 },
});
