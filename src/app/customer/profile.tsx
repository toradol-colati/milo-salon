import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Card, CardList, ListRow } from '@/components/card';
import { DeleteAccount } from '@/components/delete-account';
import { Notice, useFeedback } from '@/components/feedback';
import { FormSkeleton, SwitchRow } from '@/components/fields';
import {
  DownloadIcon,
  KeyRoundIcon,
  LogOutIcon,
  MailIcon,
  ShieldCheckIcon,
} from '@/components/icons';
import { ProfileFields } from '@/components/profile-fields';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { signOut } from '@/lib/auth-client';
import { useMe, useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { shareText } from '@/lib/export';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatPhone, isValidPhone, normalizePhone } from '@shared/phone';

export default function CustomerProfileScreen() {
  const feedback = useFeedback();
  const me = useMe();
  const profile = useSessionQuery(api.customer.profile);
  const updateProfile = useMutation(api.customer.updateProfile);
  const exportData = useMutation(api.customer.exportData);
  /** Ciò che si sta scrivendo; `null` finché non si tocca nulla. */
  const [draft, setDraft] = useState<{ name: string; phone: string } | null>(null);
  const [saving, runSave] = useBusy();
  const [exporting, runExport] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const header = <ScreenHeader title="Il tuo profilo" />;
  if (profile === undefined) {
    return (
      <Screen header={header}>
        <FormSkeleton label="Carico il profilo" />
      </Screen>
    );
  }
  const saved = { name: profile.name, phone: profile.phone ? formatPhone(profile.phone) : '' };
  const form = draft ?? saved;
  const changed =
    form.name.trim() !== saved.name || normalizePhone(form.phone) !== profile.phone;

  const save = () =>
    runSave(async () => {
      setFailure(null);
      try {
        await updateProfile(form);
        setDraft(null);
        feedback.toast('Profilo aggiornato');
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  const setReminders = (wanted: boolean) =>
    runSave(async () => {
      try {
        await updateProfile({ remindersOff: !wanted });
      } catch (error) {
        feedback.toast(reportError(error).message, { tone: 'error' });
      }
    });

  const download = () =>
    runExport(async () => {
      try {
        const data = await exportData({});
        const shared = await shareText(
          'i-miei-dati.json',
          'I miei dati',
          JSON.stringify(data, null, 2),
        );
        if (!shared) {
          feedback.toast('Da questo dispositivo non si può esportare.', { tone: 'error' });
        }
      } catch (error) {
        feedback.toast(reportError(error).message, { tone: 'error' });
      }
    });

  return (
    <Screen header={header}>
      <View style={styles.form}>
        <ProfileFields
          name={form.name}
          phone={form.phone}
          onChangeName={(name) => setDraft({ ...form, name })}
          onChangePhone={(phone) => setDraft({ ...form, phone })}
        />
        {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
        {changed ? (
          <Button
            label="Salva"
            disabled={form.name.trim() === '' || !isValidPhone(normalizePhone(form.phone))}
            loading={saving}
            onPress={() => void save()}
            testID="profile-save"
          />
        ) : null}
      </View>

      <Section title="Avvisi">
        <Card>
          <SwitchRow
            label="Promemoria per email"
            detail="Prima di ogni appuntamento. Conferme e disdette arrivano comunque."
            value={!profile.remindersOff}
            onChange={(wanted) => void setReminders(wanted)}
          />
        </Card>
      </Section>

      <Section title="Accesso">
        <CardList>
          <ListRow
            icon={MailIcon}
            title="Email"
            subtitle={me?.email}
            onPress={() => router.push('/customer/email')}
            testID="profile-email"
          />
          <ListRow
            icon={KeyRoundIcon}
            title="Password"
            subtitle="Cambiala se pensi che qualcuno la conosca"
            onPress={() => router.push('/customer/password')}
            testID="profile-password"
          />
        </CardList>
        <Button
          label="Esci"
          icon={LogOutIcon}
          variant="secondary"
          onPress={() => void signOut()}
          testID="profile-sign-out"
        />
      </Section>

      <Section title="I tuoi dati">
        <CardList>
          <ListRow
            icon={ShieldCheckIcon}
            title="Informativa sulla privacy"
            onPress={() => router.push('/privacy')}
          />
          <ListRow
            icon={DownloadIcon}
            title="Scarica i tuoi dati"
            subtitle="Tutto quello che l’app conserva su di te"
            right={exporting ? <View /> : undefined}
            onPress={() => void download()}
            testID="profile-export"
          />
        </CardList>
        <DeleteAccount />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
