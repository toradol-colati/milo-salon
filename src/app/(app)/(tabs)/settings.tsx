import Constants from 'expo-constants';
import { router } from 'expo-router';

import { Button } from '@/components/button';
import { Badge, CardList, ListRow } from '@/components/card';
import { useFeedback } from '@/components/feedback';
import {
  CalendarCheckIcon,
  CalendarClockIcon,
  ClockIcon,
  HistoryIcon,
  LogOutIcon,
  ScissorsIcon,
  ShieldCheckIcon,
  StoreIcon,
  TrashIcon,
} from '@/components/icons';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { authClient, signOut as signOutHere } from '@/lib/auth-client';
import { useSessionQuery } from '@/lib/convex';
import { api } from '@convex/_generated/api';
import { TRASH_DAYS } from '@shared/defaults';

export default function SettingsScreen() {
  const feedback = useFeedback();
  const me = useSessionQuery(api.me.get);
  const settings = useSessionQuery(api.settings.get);
  const services = useSessionQuery(api.services.list, {});
  const twoFactor = Boolean(authClient.useSession().data?.user.twoFactorEnabled);

  async function signOut() {
    const confirmed = await feedback.confirm({
      title: 'Uscire dall’account?',
      message: 'Per rientrare serviranno email e password.',
      confirmLabel: 'Esci',
    });
    if (confirmed) {
      await signOutHere();
    }
  }

  return (
    <Screen bottomInset={false} header={<ScreenHeader title="Impostazioni" leading="none" />}>
      <Section title="Negozio">
        <CardList>
          <ListRow
            icon={ScissorsIcon}
            title="Servizi e prezzi"
            subtitle={
              services === undefined
                ? undefined
                : services.length === 1
                  ? '1 servizio attivo'
                  : `${services.length} servizi attivi`
            }
            onPress={() => router.push('/settings/services')}
            testID="settings-services"
          />
          <ListRow
            icon={ClockIcon}
            title="Orari di apertura"
            subtitle="Giorni e fasce in cui si prendono appuntamenti"
            onPress={() => router.push('/settings/hours')}
            testID="settings-hours"
          />
          <ListRow
            icon={CalendarCheckIcon}
            title="Prenotazioni dei clienti"
            subtitle="Dall’app, da soli"
            right={
              settings ? (
                <Badge
                  label={settings.bookingEnabled ? 'Aperte' : 'Chiuse'}
                  tone={settings.bookingEnabled ? 'green' : 'neutral'}
                />
              ) : undefined
            }
            onPress={() => router.push('/settings/booking')}
            testID="settings-booking"
          />
          <ListRow
            icon={CalendarClockIcon}
            title="Regole dell’agenda"
            subtitle="Ogni quanto inizia un appuntamento, limiti per i clienti"
            onPress={() => router.push('/settings/rules')}
            testID="settings-rules"
          />
          <ListRow
            icon={StoreIcon}
            title="Dati del negozio"
            subtitle={settings?.shopName}
            onPress={() => router.push('/settings/shop')}
            testID="settings-shop"
          />
        </CardList>
      </Section>

      <Section title="Sicurezza e dati">
        <CardList>
          <ListRow
            icon={ShieldCheckIcon}
            title="Accesso e sicurezza"
            subtitle={
              twoFactor
                ? 'Email, password e verifica in due passaggi'
                : 'Email e password. Verifica in due passaggi non attiva'
            }
            onPress={() => router.push('/settings/security')}
            testID="settings-security"
          />
          <ListRow
            icon={TrashIcon}
            title="Cestino"
            subtitle={`Le schede eliminate negli ultimi ${TRASH_DAYS} giorni`}
            onPress={() => router.push('/settings/trash')}
            testID="settings-trash"
          />
          <ListRow
            icon={HistoryIcon}
            title="Registro delle attività"
            subtitle="Accessi e modifiche dell’ultimo anno"
            onPress={() => router.push('/settings/activity')}
            testID="settings-activity"
          />
        </CardList>
      </Section>

      <Section title="Account">
        <CardList>
          <ListRow title={me?.name || 'Account'} subtitle={me?.email} />
        </CardList>
        <Button
          label="Esci"
          icon={LogOutIcon}
          variant="secondary"
          onPress={() => void signOut()}
          testID="settings-sign-out"
        />
      </Section>

      <AppText variant="small" style={{ textAlign: 'center' }}>
        Milo Salon · versione {Constants.expoConfig?.version ?? '1.0.0'}
      </AppText>
    </Screen>
  );
}
