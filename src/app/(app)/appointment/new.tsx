import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { MonthCalendar } from '@/components/calendar';
import { Card } from '@/components/card';
import { ClientPicker, type SelectedClient } from '@/components/client-picker';
import { Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, FormSkeleton, TextField } from '@/components/fields';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { SlotPicker } from '@/components/slot-picker';
import { AppText } from '@/components/text';
import { showAgendaDate } from '@/lib/agenda-store';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { useNow } from '@/lib/now';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatDateLong, formatDuration, formatTimeRange } from '@shared/format';
import { dateKeyOf, isValidDateKey, MINUTE_MS, type DateKey } from '@shared/time';

function parseInstant(value: string | undefined): number | null {
  const instant = Number(value);
  return value !== undefined && Number.isSafeInteger(instant) && instant > 0 ? instant : null;
}

/** Ciò che Milo ha confermato rispondendo agli avvisi del server. */
type Answers = { force?: true; phoneOwner?: 'same' | 'other' };

export default function NewAppointmentScreen() {
  const params = useLocalSearchParams<{ date?: string; start?: string; clientId?: string }>();
  const now = useNow();
  const feedback = useFeedback();
  const services = useSessionQuery(api.services.list, {});
  const preset = useSessionQuery(
    api.clients.get,
    params.clientId ? { id: params.clientId as Id<'clients'> } : 'skip',
  );
  const createAppointment = useMutation(api.appointments.create);

  const [start, setStart] = useState(() => parseInstant(params.start));
  const [dateKey, setDateKey] = useState<DateKey>(() => {
    const instant = parseInstant(params.start);
    if (instant !== null) return dateKeyOf(instant);
    return params.date && isValidDateKey(params.date) ? params.date : dateKeyOf(Date.now());
  });
  const [serviceId, setServiceId] = useState<Id<'services'> | null>(null);
  const [chosenClient, setChosenClient] = useState<SelectedClient | null | undefined>(undefined);
  const [notes, setNotes] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Le conferme già date nell'ultimo tentativo: a una seconda domanda restano valide. */
  const [given, setGiven] = useState<Answers>({});

  if (services === undefined) {
    return (
      <Screen header={<ScreenHeader title="Nuovo appuntamento" leading="close" />}>
        <FormSkeleton fields={4} label="Preparo il modulo" />
      </Screen>
    );
  }

  // Finché Milo non tocca la scelta del cliente vale quello con cui è stata aperta la schermata.
  const client: SelectedClient | null =
    chosenClient !== undefined
      ? chosenClient
      : preset
        ? {
            kind: 'existing',
            id: preset.client._id,
            name: preset.client.name,
            phone: preset.client.phone,
            hasAccount: preset.client.hasAccount,
          }
        : null;
  const service = services.find((candidate) => candidate._id === serviceId) ?? services.at(0);
  const clientReady = client !== null && (client.kind === 'existing' || client.name.trim() !== '');
  const canSave = service !== undefined && start !== null && clientReady;

  const save = (answers: Answers) =>
    runSave(async () => {
      if (service === undefined || start === null || client === null) return;
      setFailure(null);
      setGiven(answers);
      try {
        await createAppointment({
          ...(client.kind === 'existing'
            ? { clientId: client.id }
            : {
                newClient: {
                  name: client.name,
                  phone: client.phone.trim() || undefined,
                  phoneOwner: answers.phoneOwner,
                },
              }),
          serviceId: service._id,
          start,
          notes: notes.trim() || undefined,
          force: answers.force,
        });
        showAgendaDate(dateKeyOf(start), 'day');
        feedback.toast('Appuntamento salvato');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  const asksForce = failure?.code === 'OUTSIDE_HOURS' || failure?.code === 'BLOCKED';
  const asksClient = failure?.code === 'CONFIRM_CLIENT';
  const needsConfirmation = asksForce || asksClient;

  return (
    <Screen
      header={<ScreenHeader title="Nuovo appuntamento" leading="close" />}
      footer={
        <>
          {failure ? (
            <Notice
              tone={needsConfirmation ? 'warning' : 'danger'}
              title={needsConfirmation ? failure.message : undefined}
              actions={
                asksClient ? (
                  <>
                    <Button
                      label="È la stessa persona"
                      variant="dark"
                      size="compact"
                      loading={saving && given.phoneOwner === 'same'}
                      onPress={() => void save({ ...given, phoneOwner: 'same' })}
                      testID="appointment-same-client"
                    />
                    <Button
                      label="È un’altra"
                      variant="secondary"
                      size="compact"
                      loading={saving && given.phoneOwner === 'other'}
                      onPress={() => void save({ ...given, phoneOwner: 'other' })}
                      testID="appointment-other-client"
                    />
                  </>
                ) : asksForce ? (
                  <Button
                    label="Inserisci comunque"
                    variant="dark"
                    size="compact"
                    loading={saving}
                    onPress={() => void save({ ...given, force: true })}
                    testID="appointment-force"
                  />
                ) : undefined
              }>
              {asksClient
                ? 'Il numero l’ha scritto chi si è registrato, e nessuno l’ha verificato. Se è la stessa persona vedrà l’appuntamento nell’app. Se hai un dubbio scegli «È un’altra»: le schede si uniscono anche dopo.'
                : asksForce
                  ? 'Puoi inserirlo lo stesso: decidi tu.'
                  : failure.message}
            </Notice>
          ) : null}
          {service !== undefined && start !== null ? (
            <AppText variant="small" style={{ textAlign: 'center' }}>
              {formatDateLong(dateKeyOf(start))} ·{' '}
              {formatTimeRange(start, start + service.durationMinutes * MINUTE_MS)}
            </AppText>
          ) : null}
          <Button
            label="Salva appuntamento"
            disabled={!canSave}
            loading={saving && !needsConfirmation}
            onPress={() => void save({})}
            testID="appointment-save"
          />
        </>
      }>
      <Section title="Cliente">
        <ClientPicker
          value={client}
          onChange={(value) => {
            setChosenClient(value);
            setFailure(null);
          }}
        />
      </Section>

      <Section title="Servizio">
        {services.length === 0 ? (
          <Notice
            tone="warning"
            title="Nessun servizio attivo"
            actions={
              <Button
                label="Vai ai servizi"
                variant="dark"
                size="compact"
                onPress={() => router.replace('/settings/services')}
              />
            }>
            Per prendere appuntamenti serve almeno un servizio. Aggiungilo dalle Impostazioni.
          </Notice>
        ) : (
          <ChipGroup>
            {services.map((candidate) => (
              <Chip
                key={candidate._id}
                label={candidate.name}
                detail={formatDuration(candidate.durationMinutes)}
                selected={candidate._id === service?._id}
                onPress={() => {
                  setServiceId(candidate._id);
                  setFailure(null);
                }}
                testID={`service-${candidate.name}`}
              />
            ))}
          </ChipGroup>
        )}
      </Section>

      <Section
        title="Quando"
        action={
          <Button
            label={calendarOpen ? 'Chiudi calendario' : 'Cambia giorno'}
            variant="ghost"
            size="compact"
            onPress={() => setCalendarOpen(!calendarOpen)}
            testID="appointment-change-day"
          />
        }>
        <AppText variant="subheading">{formatDateLong(dateKey)}</AppText>
        {calendarOpen ? (
          <Card>
            <MonthCalendar
              value={dateKey}
              today={dateKeyOf(now)}
              onChange={(selected) => {
                setDateKey(selected);
                setStart(null);
                setFailure(null);
                setCalendarOpen(false);
              }}
            />
          </Card>
        ) : null}
        {service !== undefined ? (
          <View>
            <SlotPicker
              key={dateKey}
              dateKey={dateKey}
              durationMinutes={service.durationMinutes}
              value={start}
              now={now}
              onChange={(selected) => {
                setStart(selected);
                setFailure(null);
              }}
            />
          </View>
        ) : null}
      </Section>

      <Section title="Nota">
        <TextField
          placeholder="Facoltativa: per esempio «porta anche il figlio»"
          accessibilityLabel="Nota"
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={500}
          testID="appointment-notes"
        />
      </Section>
    </Screen>
  );
}
