import Constants from 'expo-constants';
import { router } from 'expo-router';

import { Button } from '@/components/button';
import { CardList, ListRow } from '@/components/card';
import { useFeedback } from '@/components/feedback';
import {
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
import { authClient } from '@/lib/auth-client';
import { useStaffQuery } from '@/lib/convex';
import { api } from '@convex/_generated/api';

export default function SettingsScreen() {
  const feedback = useFeedback();
  const me = useStaffQuery(api.me.get);
  const settings = useStaffQuery(api.settings.get);
  const services = useStaffQuery(api.services.list, {});
  const trash = useStaffQuery(api.trash.list, {});
  const twoFactor = Boolean(authClient.useSession().data?.user.twoFactorEnabled);

  async function signOut() {
    const confirmed = await feedback.confirm({
      title: 'Uscire dall’account?',
      message: 'Per rientrare serviranno email e password.',
      confirmLabel: 'Esci',
    });
    if (confirmed) {
      await authClient.signOut().catch(() => undefined);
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
                ? 'Password e verifica in due passaggi'
                : 'Password. Verifica in due passaggi non attiva'
            }
            onPress={() => router.push('/settings/security')}
            testID="settings-security"
          />
          <ListRow
            icon={TrashIcon}
            title="Cestino"
            subtitle={
              trash === undefined
                ? undefined
                : trash.length === 0
                  ? 'Vuoto'
                  : trash.length === 1
                    ? '1 scheda eliminata'
                    : `${trash.length} schede eliminate`
            }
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
