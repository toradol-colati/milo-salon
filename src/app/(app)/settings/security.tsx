import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { HoldButton } from '@/components/button';
import { Badge, CardList, ListRow } from '@/components/card';
import { Notice, useFeedback } from '@/components/feedback';
import {
  KeyRoundIcon,
  LogOutIcon,
  MailIcon,
  MonitorSmartphoneIcon,
  ShieldCheckIcon,
} from '@/components/icons';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { authClient } from '@/lib/auth-client';
import { useMe } from '@/lib/convex';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';

export default function SecurityScreen() {
  const feedback = useFeedback();
  const me = useMe();
  const session = authClient.useSession();
  const twoFactor = Boolean(session.data?.user.twoFactorEnabled);
  /** Su quanti dispositivi è aperto l'account; `null` finché il server non risponde. */
  const [devices, setDevices] = useState<number | null>(null);
  const [revoking, runRevoke] = useBusy();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    authClient.listSessions().then(
      (result) => {
        if (current && result.data) setDevices(result.data.length);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);

  const revokeOthers = () =>
    runRevoke(async () => {
      setError(null);
      try {
        const result = await authClient.revokeOtherSessions();
        if (result.error) {
          haptics.error();
          setError(describeAuthError(result.error));
          return;
        }
        setDevices(1);
        feedback.toast('Gli altri dispositivi sono stati scollegati');
      } catch {
        haptics.error();
        setError(describeAuthError(null));
      }
    });

  return (
    <Screen header={<ScreenHeader title="Accesso e sicurezza" />}>
      <Section title="Per entrare">
        <CardList>
          <ListRow
            icon={MailIcon}
            title="Email"
            subtitle={me?.email}
            onPress={() => router.push('/settings/email')}
            testID="security-email"
          />
          <ListRow
            icon={KeyRoundIcon}
            title="Password"
            subtitle="Cambiala se pensi che qualcuno la conosca"
            onPress={() => router.push('/settings/password')}
            testID="security-password"
          />
          <ListRow
            icon={ShieldCheckIcon}
            title="Verifica in due passaggi"
            subtitle={twoFactor ? 'Password più un codice' : 'Basta la password'}
            right={
              <Badge label={twoFactor ? 'Attiva' : 'Non attiva'} tone={twoFactor ? 'green' : 'neutral'} />
            }
            onPress={() => router.push('/settings/two-factor')}
            testID="security-two-factor"
          />
        </CardList>
      </Section>

      <Section title="Dove è aperto l’account">
        <CardList>
          <ListRow
            icon={MonitorSmartphoneIcon}
            title={
              devices === null
                ? 'Questo dispositivo'
                : devices === 1
                  ? 'Solo questo dispositivo'
                  : `${devices} dispositivi`
            }
            subtitle="Ognuno resta collegato per 90 giorni dall’ultimo uso"
          />
        </CardList>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {devices !== null && devices > 1 ? (
          <HoldButton
            label="Scollega gli altri dispositivi"
            icon={LogOutIcon}
            variant="dark"
            loading={revoking}
            onConfirm={() => void revokeOthers()}
            testID="security-revoke"
          />
        ) : null}
      </Section>
    </Screen>
  );
}
