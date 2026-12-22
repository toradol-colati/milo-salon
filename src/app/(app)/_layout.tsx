import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ErrorScreen } from '@/components/error-screen';
import { Loading } from '@/components/feedback';
import { UserXIcon } from '@/components/icons';
import { AppText } from '@/components/text';
import { authClient } from '@/lib/auth-client';
import { useStaffQuery } from '@/lib/convex';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} />;
}

const FORM = { presentation: 'fullScreenModal' } as const;

/** Aprendo l'app da un link a una schermata interna, sotto c'è comunque l'agenda. */
export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  const current = useStaffQuery(api.me.get);
  // Si tiene l'ultima risposta: se il collegamento cade per un attimo le
  // schermate restano dove sono invece di tornare al caricamento.
  const [known, setKnown] = useState(current);
  if (current != null && current !== known) {
    setKnown(current);
  }
  const me = current ?? known;

  if (me == null) {
    return <Loading />;
  }
  if (!me.isStaff) {
    return <NotEnabled email={me.email} />;
  }
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      {/*
        I moduli salgono dal basso e coprono tutto lo schermo. Su iPhone il
        foglio parziale ('modal') avrebbe bisogno di margini e di calcoli per
        la tastiera diversi dal resto dell'app; a tutto schermo si comportano
        come ogni altra schermata.
      */}
      <Stack.Screen name="appointment/new" options={FORM} />
      <Stack.Screen name="appointment/move" options={FORM} />
      <Stack.Screen name="block/new" options={FORM} />
      <Stack.Screen name="client/new" options={FORM} />
    </Stack>
  );
}

/** L'account esiste ma non lavora in negozio: non vede nulla dell'agenda. */
function NotEnabled({ email }: { email: string }) {
  return (
    <View style={styles.container}>
      <UserXIcon color={colors.accentText} size={36} strokeWidth={1.75} />
      <AppText accessibilityRole="header" variant="heading" style={styles.center}>
        Account non abilitato
      </AppText>
      <AppText style={styles.center}>
        {email ? `L’account ${email}` : 'Questo account'} non può usare l’agenda. Chiedi a chi
        gestisce l’app di abilitarlo.
      </AppText>
      <Button
        label="Esci"
        variant="secondary"
        onPress={() => void authClient.signOut().catch(() => undefined)}
        style={styles.action}
      />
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
  action: { marginTop: spacing.md, minWidth: 200 },
});
