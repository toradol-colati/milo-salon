import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, FormSkeleton, SwitchRow, TextField } from '@/components/fields';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import type { Settings } from '@/lib/types';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { missingForBooking } from '@shared/booking';

/** Mesi proposti per la conservazione. La scelta è di Milo: nessuna è già accesa. */
const RETENTION_OPTIONS = [12, 24, 36, 60];

export default function BookingSettingsScreen() {
  const settings = useSessionQuery(api.settings.get);
  if (settings === undefined) {
    return (
      <Screen header={<ScreenHeader title="Prenotazioni dei clienti" />}>
        <FormSkeleton fields={4} label="Carico le impostazioni" />
      </Screen>
    );
  }
  return <BookingForm initial={settings} />;
}

function BookingForm({ initial }: { initial: Settings }) {
  const feedback = useFeedback();
  const updateSettings = useMutation(api.settings.update);
  const [open, setOpen] = useState(initial.bookingEnabled === true);
  const [legalName, setLegalName] = useState(initial.legalName ?? '');
  const [vatNumber, setVatNumber] = useState(initial.vatNumber ?? '');
  const [privacyEmail, setPrivacyEmail] = useState(initial.privacyEmail ?? '');
  const [retention, setRetention] = useState<number | null>(initial.retentionMonths ?? null);
  const [saving, run] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const missing = missingForBooking({
    ...initial,
    legalName: legalName.trim(),
    privacyEmail: privacyEmail.trim(),
    retentionMonths: retention ?? undefined,
  });

  const save = () =>
    run(async () => {
      setFailure(null);
      try {
        await updateSettings({
          bookingEnabled: open,
          legalName,
          vatNumber,
          privacyEmail,
          retentionMonths: retention,
        });
        feedback.toast(
          open === (initial.bookingEnabled === true)
            ? 'Impostazioni salvate'
            : open
              ? 'I clienti possono prenotare'
              : 'Prenotazioni dall’app chiuse',
        );
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Prenotazioni dei clienti" />}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          <Button label="Salva" loading={saving} onPress={() => void save()} testID="booking-save" />
        </>
      }>
      <Card>
        <SwitchRow
          label="I clienti prenotano dall’app"
          detail="Si registrano, vedono solo gli orari liberi e gestiscono i loro appuntamenti."
          value={open}
          onChange={(value) => {
            setOpen(value);
            setFailure(null);
          }}
        />
      </Card>

      {missing.length > 0 ? (
        <Notice tone="warning" title="Prima di aprire manca">
          {`${missing.join(', ')}.`}
        </Notice>
      ) : null}

      <Section title="Chi risponde dei dati" style={styles.form}>
        <AppText variant="small">
          Compaiono nell’informativa sulla privacy che i clienti leggono prima di registrarsi.
        </AppText>
        <TextField
          label="Titolare dei dati"
          hint="Il nome della ditta, oppure il tuo nome e cognome."
          value={legalName}
          onChangeText={setLegalName}
          autoCapitalize="words"
          maxLength={120}
          testID="booking-legal-name"
        />
        <TextField
          label="Partita IVA"
          hint="Facoltativa."
          value={vatNumber}
          onChangeText={setVatNumber}
          inputMode="numeric"
          keyboardType="number-pad"
          maxLength={13}
          testID="booking-vat"
        />
        <TextField
          label="Email per le richieste sulla privacy"
          value={privacyEmail}
          onChangeText={setPrivacyEmail}
          autoCapitalize="none"
          autoCorrect={false}
          inputMode="email"
          keyboardType="email-address"
          maxLength={120}
          testID="booking-privacy-email"
        />
      </Section>

      <Section title="Per quanto tenere le schede">
        <ChipGroup>
          {RETENTION_OPTIONS.map((months) => (
            <Chip
              key={months}
              label={months === 12 ? '1 anno' : `${months / 12} anni`}
              selected={retention === months}
              onPress={() => setRetention(months)}
              testID={`booking-retention-${months}`}
            />
          ))}
        </ChipGroup>
        <AppText variant="small">
          Chi non viene da più di questo tempo finisce da solo nel cestino, e dopo 30 giorni si
          cancella. La durata la decidi tu: dev’essere quella che ti serve davvero.
        </AppText>
      </Section>

      <Section title="Informativa">
        <Notice title="Falla controllare prima di aprire">
          Il testo descrive ciò che fa l’app e usa i dati qui sopra. È una base di partenza: chi ti
          segue per la privacy deve leggerla e dirti se va bene.
        </Notice>
        <Button
          label="Leggi l’informativa"
          variant="secondary"
          onPress={() => router.push('/privacy')}
        />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
