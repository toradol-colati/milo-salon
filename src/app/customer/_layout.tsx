import { Stack, type ErrorBoundaryProps } from 'expo-router';

import { ErrorScreen } from '@/components/error-screen';
import { colors } from '@/theme';

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} />;
}

export const unstable_settings = { anchor: 'index' };

/** Le schermate del cliente. Che lo sia lo controlla src/app/_layout.tsx, e il server a ogni richiesta. */
export default function CustomerLayout() {
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="appointment/move" options={{ presentation: 'fullScreenModal' }} />
    </Stack>
  );
}
