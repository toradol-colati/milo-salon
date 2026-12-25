import { Stack, type ErrorBoundaryProps } from 'expo-router';

import { ErrorScreen } from '@/components/error-screen';
import { colors } from '@/theme';

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} />;
}

const FORM = { presentation: 'fullScreenModal' } as const;

/** Aprendo l'app da un link a una schermata interna, sotto c'è comunque l'agenda. */
export const unstable_settings = { anchor: '(tabs)' };

/** Le schermate di chi gestisce l'agenda. Che lo sia lo controlla src/app/_layout.tsx, e il server a ogni richiesta. */
export default function AppLayout() {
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
