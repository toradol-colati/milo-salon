import { ConvexBetterAuthProvider } from '@convex-dev/better-auth/react';
import { useConvexAuth, useMutation } from 'convex/react';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ConnectionNoticeProvider } from '@/components/connection-notice';
import { ErrorScreen } from '@/components/error-screen';
import { FeedbackProvider, Loading } from '@/components/feedback';
import { SessionRecovery, useSessionRefusal } from '@/components/session-recovery';
import { authClient, setEndedElsewhere } from '@/lib/auth-client';
import { readBookingDraft, readPendingProfile, savePendingProfile } from '@/lib/booking-draft';
import { isConfigured } from '@/lib/config';
import { convex, useMe } from '@/lib/convex';
import { readRole, saveRole, setHome } from '@/lib/role';
import { colors, fontAssets } from '@/theme';
import { api } from '@convex/_generated/api';

SplashScreen.preventAutoHideAsync().catch(() => {
  // Succede se lo splash è già stato nascosto: non è un problema.
});

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.accent,
    background: colors.background,
    card: colors.surface,
    text: colors.inkStrong,
    border: colors.border,
  },
};

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  // Cambiare questa chiave rimonta il collegamento a Convex: serve a
  // ripartire quando la sessione c'è ma il collegamento si è perso.
  const [connectionKey, setConnectionKey] = useState(0);

  if (!isConfigured || convex === null) {
    return <MissingConfiguration />;
  }
  // Se un carattere non si carica l'app parte lo stesso, con quello di sistema.
  if (!fontsLoaded && !fontError) {
    return null;
  }
  return (
    <ConvexBetterAuthProvider key={connectionKey} client={convex} authClient={authClient}>
      <ThemeProvider value={navigationTheme}>
        <FeedbackProvider>
          <ConnectionNoticeProvider>
            <RootNavigator onReconnect={() => setConnectionKey((key) => key + 1)} />
          </ConnectionNoticeProvider>
          <StatusBar style="dark" />
        </FeedbackProvider>
      </ThemeProvider>
    </ConvexBetterAuthProvider>
  );
}

function RootNavigator({ onReconnect }: { onReconnect: () => void }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const session = authClient.useSession();
  const hasSession = Boolean(session.data?.session);
  // La sessione è salvata sul dispositivo ma Convex non l'ha (ancora)
  // riconosciuta: capita per un attimo dopo l'accesso, e più a lungo se manca
  // la rete proprio quando va rinnovata. Non è un'uscita: l'app resta aperta.
  const stalled = hasSession && !isAuthenticated && !isLoading;
  // Quando la sessione cambia restando dentro (password nuova, verifica in due
  // passaggi attivata) Convex torna per un istante «in attesa» mentre la
  // riconosce. In quell'istante vale la risposta di prima: altrimenti l'app
  // mostrerebbe l'accesso e poi ripartirebbe dall'agenda, perdendo la schermata.
  const [signedIn, setSignedIn] = useState(false);
  const nextSignedIn = isLoading && hasSession ? signedIn : isAuthenticated || stalled;
  if (nextSignedIn !== signedIn) {
    setSignedIn(nextSignedIn);
  }
  // `null` è la risposta del server a una sessione chiusa da fuori: un altro
  // dispositivo ha scollegato questo, o la password è stata reimpostata.
  useSessionRefusal(useMe() === null, onReconnect);
  useEffect(() => {
    // Rientrati, l'avviso «sei stato scollegato» ha fatto il suo lavoro.
    if (isAuthenticated) setEndedElsewhere(false);
  }, [isAuthenticated]);

  const { role, area, landing } = useArea(nextSignedIn, isLoading);

  // Una volta mostrata, la navigazione non si smonta più: un ricaricamento
  // della sessione non deve far perdere la schermata in cui ci si trova.
  const [ready, setReady] = useState(false);
  if (!isLoading && role !== 'unknown' && !ready) {
    setReady(true);
  }
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) {
    return (
      <>
        <Loading />
        <SessionRecovery stalled={stalled} onReconnect={onReconnect} />
      </>
    );
  }
  return (
    <>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        {/*
          Chi è collegato vede solo le sue schermate. È una comodità, non una
          difesa: i dati li protegge il server, che ricontrolla ogni richiesta.
        */}
        <Stack.Protected guard={area === 'staff'} redirectTo={landing}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={area === 'customer'} redirectTo={landing}>
          <Stack.Screen name="customer" />
        </Stack.Protected>
        <Stack.Protected guard={area === 'new'} redirectTo={landing}>
          <Stack.Screen name="complete-profile" />
        </Stack.Protected>
        <Stack.Protected guard={area === 'guest'} redirectTo={landing}>
          <Stack.Screen name="welcome" />
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="sign-up" />
          <Stack.Screen name="forgot-password" />
        </Stack.Protected>
        <Stack.Screen name="book" />
        <Stack.Screen name="privacy" />
      </Stack>
      <SessionRecovery stalled={stalled} onReconnect={onReconnect} />
    </>
  );
}

type Area = 'staff' | 'customer' | 'new' | 'guest';

/** La schermata da cui si parte in ogni area. */
const START = {
  staff: '(app)',
  customer: 'customer',
  new: 'complete-profile',
  guest: 'welcome',
} as const satisfies Record<Area, string>;

interface UserArea {
  /** Ciò che si sa adesso. */
  role: Area | 'unknown';
  /** Ciò che si mostra. */
  area: Area;
  /** Dove si arriva quando la schermata in cui ci si trova non è più permessa. */
  landing: string;
}

/**
 * Quali schermate spettano a chi usa l'app. Mentre si aspetta una
 * risposta resta l'area di prima, così entrando non si vede passare una
 * schermata vuota.
 */
function useArea(signedIn: boolean, isLoading: boolean): UserArea {
  const answered = useMe()?.role;
  const enroll = useMutation(api.customer.enroll);
  // All'avvio vale il ricordo dell'ultima volta, finché il server non risponde.
  const [known, setKnown] = useState<Area | 'unknown'>(() => readRole() ?? 'unknown');
  const [area, setArea] = useState<Area>('guest');
  const [landing, setLanding] = useState<string>(START.guest);
  /** Vero quando si è già provato a completare il profilo con i dati della registrazione. */
  const [enrollTried, setEnrollTried] = useState(false);

  const waiting = isLoading && !signedIn;
  const role: Area | 'unknown' = waiting
    ? 'unknown'
    : !signedIn
      ? 'guest'
      : (answered ?? (known === 'guest' ? 'unknown' : known));
  if (!waiting && role !== known) setKnown(role);
  if (role !== 'new' && enrollTried) setEnrollTried(false);
  if (role !== 'unknown' && role !== area && (role !== 'new' || enrollTried)) {
    setArea(role);
    // Chi aveva scelto un orario prima di entrare riprende da lì.
    setLanding(role === 'customer' && readBookingDraft()?.start ? 'book' : START[role]);
  }

  const isNew = role === 'new';
  useEffect(() => {
    if (!isNew) return;
    const complete = async () => {
      const profile = readPendingProfile();
      // Se non riesce, la schermata «Completa il profilo» riparte da questi dati.
      if (profile !== null) await enroll(profile).catch(() => undefined);
      setEnrollTried(true);
    };
    void complete();
  }, [isNew, enroll]);

  useEffect(() => {
    if (answered) saveRole(answered === 'new' ? null : answered);
    if (answered === 'customer') savePendingProfile(null);
  }, [answered]);
  useEffect(() => {
    setHome(area === 'staff' || area === 'customer' ? area : null);
  }, [area]);
  return { role, area, landing };
}

/** L'app è stata avviata senza dire dove si trova il backend: lo spiega invece di bloccarsi. */
function MissingConfiguration() {
  useEffect(() => {
    SplashScreen.hide();
  }, []);
  return (
    <View style={styles.missing}>
      <Text style={styles.missingTitle}>Manca la configurazione</Text>
      <Text style={styles.missingText}>
        L’app non sa dove si trova il suo server. Avvia `npx convex dev`, che scrive
        EXPO_PUBLIC_CONVEX_URL nel file .env.local, poi riavvia `npx expo start`.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  missing: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  missingTitle: { fontSize: 22, fontWeight: '700', color: colors.inkStrong, textAlign: 'center' },
  missingText: { fontSize: 16, lineHeight: 23, color: colors.ink, textAlign: 'center', maxWidth: 420 },
});
