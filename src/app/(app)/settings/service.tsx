import { useMutation } from 'convex/react';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, FormSkeleton, SwitchRow, TextField } from '@/components/fields';
import { MinusIcon, PlusIcon, ScissorsIcon } from '@/components/icons';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import type { Service } from '@/lib/types';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { MAX_APPOINTMENT_MINUTES } from '@shared/defaults';
import { formatDuration, parsePrice, priceToInput } from '@shared/format';

const DURATIONS = [15, 20, 30, 45, 60, 90];

export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const services = useSessionQuery(api.services.list, { includeInactive: true });

  const title = id ? 'Modifica servizio' : 'Nuovo servizio';
  if (services === undefined) {
    return (
      <Screen header={<ScreenHeader title={title} />}>
        <FormSkeleton label="Carico il servizio" />
      </Screen>
    );
  }
  const service = id ? services.find((candidate) => candidate._id === id) : undefined;
  if (id && service === undefined) {
    return (
      <Screen header={<ScreenHeader title={title} />}>
        <EmptyState
          icon={ScissorsIcon}
          title="Servizio non trovato"
          action={<Button label="Torna indietro" variant="secondary" onPress={goBack} />}
        />
      </Screen>
    );
  }
  return <ServiceForm title={title} service={service} />;
}

function ServiceForm({ title, service }: { title: string; service: Service | undefined }) {
  const feedback = useFeedback();
  const createService = useMutation(api.services.create);
  const updateService = useMutation(api.services.update);

  const [name, setName] = useState(service?.name ?? '');
  const [duration, setDuration] = useState(service?.durationMinutes ?? 30);
  const [price, setPrice] = useState(priceToInput(service?.priceCents));
  const [active, setActive] = useState(service?.active ?? true);
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const priceCents = parsePrice(price);
  const priceError = priceCents === null ? 'Scrivi solo la cifra, per esempio 18 oppure 18,50.' : null;
  const canSave = name.trim() !== '' && priceCents !== null;

  const save = () =>
    runSave(async () => {
      if (priceCents === null) return;
      setFailure(null);
      try {
        if (service) {
          await updateService({
            id: service._id as Id<'services'>,
            name,
            durationMinutes: duration,
            priceCents: priceCents ?? null,
            active,
          });
        } else {
          await createService({ name, durationMinutes: duration, priceCents });
        }
        feedback.toast(service ? 'Servizio aggiornato' : 'Servizio aggiunto');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title={title} />}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          <Button
            label={service ? 'Salva' : 'Aggiungi servizio'}
            disabled={!canSave}
            loading={saving}
            onPress={() => void save()}
            testID="service-save"
          />
        </>
      }>
      <TextField
        label="Nome"
        placeholder="Per esempio: Taglio"
        value={name}
        onChangeText={setName}
        autoCapitalize="sentences"
        maxLength={40}
        testID="service-name"
      />

      <Section title="Durata">
        <Card style={styles.durationCard}>
          <IconButton
            icon={MinusIcon}
            label="Cinque minuti in meno"
            background={colors.background}
            disabled={duration <= 5}
            onPress={() => setDuration(duration - 5)}
          />
          <AppText variant="heading" style={styles.durationValue} testID="service-duration">
            {formatDuration(duration)}
          </AppText>
          <IconButton
            icon={PlusIcon}
            label="Cinque minuti in più"
            background={colors.background}
            disabled={duration >= MAX_APPOINTMENT_MINUTES}
            onPress={() => setDuration(duration + 5)}
          />
        </Card>
        <ChipGroup>
          {DURATIONS.map((option) => (
            <Chip
              key={option}
              label={formatDuration(option)}
              selected={option === duration}
              onPress={() => setDuration(option)}
            />
          ))}
        </ChipGroup>
        {service ? (
          <AppText variant="small">
            La nuova durata vale per i prossimi appuntamenti: quelli già presi non cambiano.
          </AppText>
        ) : null}
      </Section>

      <TextField
        label="Prezzo in euro"
        placeholder="Da definire"
        hint="Facoltativo: puoi lasciarlo vuoto finché non è deciso."
        error={priceError}
        value={price}
        onChangeText={setPrice}
        inputMode="decimal"
        keyboardType="decimal-pad"
        testID="service-price"
      />

      {service ? (
        <Card>
          <SwitchRow
            label="Attivo"
            detail="Un servizio non attivo non si può più scegliere. Gli appuntamenti già presi restano."
            value={active}
            onChange={setActive}
          />
        </Card>
      ) : null}
      <View />
    </Screen>
  );
}

const styles = StyleSheet.create({
  durationCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  durationValue: { flex: 1, textAlign: 'center' },
});
