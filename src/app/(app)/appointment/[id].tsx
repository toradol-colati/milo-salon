import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, HoldButton } from '@/components/button';
import { Badge, Card, CardList, ListRow } from '@/components/card';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, TextField } from '@/components/fields';
import {
  CalendarClockIcon,
  CalendarOffIcon,
  CheckIcon,
  PhoneIcon,
  UndoIcon,
  UserXIcon,
  XIcon,
} from '@/components/icons';
import { Bone, Reveal, Skeleton } from '@/components/motion';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { countNoShows, STATUS } from '@/lib/appointments';
import { callPhone } from '@/lib/call';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useNow } from '@/lib/now';
import type { AppointmentStatus } from '@/lib/types';
import { radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatDateLong, formatDuration, formatTimeRange } from '@shared/format';
import { formatPhone } from '@shared/phone';
import { dateKeyOf, MINUTE_MS } from '@shared/time';

type SettableStatus = Exclude<AppointmentStatus, 'cancelled_by_client'>;

export default function AppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const appointmentId = id as Id<'appointments'>;
  const now = useNow();
  const feedback = useFeedback();
  const appointment = useSessionQuery(api.appointments.get, { id: appointmentId });
  const services = useSessionQuery(api.services.list, {});
  const setStatus = useMutation(api.appointments.setStatus);
  const update = useMutation(api.appointments.update);

  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [changingService, setChangingService] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Lo stato da solo non ferma due tocchi ravvicinati: arrivano prima che lo schermo si aggiorni.
  const running = useRef(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const header = <ScreenHeader title="Appuntamento" />;
  if (appointment === undefined) {
    return (
      <Screen header={header}>
        <AppointmentSkeleton />
      </Screen>
    );
  }
  if (appointment === null) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={CalendarOffIcon}
          title="Appuntamento non trovato"
          message="Potrebbe essere stato cancellato insieme alla scheda del cliente."
          action={<Button label="Torna indietro" variant="secondary" onPress={goBack} />}
        />
      </Screen>
    );
  }

  const { client, service, status } = appointment;
  const started = now >= appointment.start;
  const notes = notesDraft ?? appointment.notes ?? '';
  const notesChanged = notesDraft !== null && notesDraft.trim() !== (appointment.notes ?? '');

  async function run(key: string, action: () => Promise<unknown>, done?: () => void) {
    if (running.current) return;
    running.current = true;
    setBusy(key);
    setFailure(null);
    try {
      await action();
      done?.();
    } catch (error) {
      setFailure(reportError(error));
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  /** Cambia lo stato, esce, e per qualche secondo lascia tornare indietro con «Annulla». */
  const changeStatus = (next: Exclude<SettableStatus, 'confirmed'>, message: string) =>
    run(
      next,
      () => setStatus({ id: appointmentId, status: next }),
      () => {
        goBack();
        feedback.toast(message, {
          action: {
            label: 'Annulla',
            onPress: () => {
              setStatus({ id: appointmentId, status: 'confirmed' }).then(
                () => feedback.toast('Appuntamento di nuovo confermato'),
                (error: unknown) => feedback.toast(reportError(error).message, { tone: 'error' }),
              );
            },
          },
        });
      },
    );

  return (
    <Screen header={header}>
      <Reveal style={styles.content}>
      <Card>
        <Badge label={STATUS[status].label} tone={STATUS[status].tone} />
        <View style={styles.when}>
          <AppText variant="display">{formatTimeRange(appointment.start, appointment.end)}</AppText>
          <AppText variant="subheading">{formatDateLong(dateKeyOf(appointment.start))}</AppText>
          <AppText>
            {service.name} · {formatDuration((appointment.end - appointment.start) / MINUTE_MS)}
          </AppText>
          {appointment.source === 'app' ? (
            <AppText variant="small">Prenotato dal cliente nell’app</AppText>
          ) : null}
        </View>
        {status === 'confirmed' && services !== undefined ? (
          changingService ? (
            <ChipGroup>
              {services.map((candidate) => (
                <Chip
                  key={candidate._id}
                  label={candidate.name}
                  detail={formatDuration(candidate.durationMinutes)}
                  selected={candidate._id === appointment.serviceId}
                  onPress={() =>
                    void run(
                      'service',
                      () => update({ id: appointmentId, serviceId: candidate._id }),
                      () => setChangingService(false),
                    )
                  }
                />
              ))}
            </ChipGroup>
          ) : (
            <Button
              label="Cambia servizio"
              variant="ghost"
              size="compact"
              onPress={() => setChangingService(true)}
              style={styles.textAction}
            />
          )
        ) : null}
      </Card>

      {failure ? <Notice tone="danger">{failure.message}</Notice> : null}

      <Section title="Cliente">
        <CardList>
          <ListRow
            title={client.name}
            subtitle={
              client.noShowCount > 0
                ? `${countNoShows(client.noShowCount)} in passato`
                : 'Apri la scheda con lo storico'
            }
            onPress={() => router.push({ pathname: '/client/[id]', params: { id: client._id } })}
            testID="appointment-client"
          />
          {client.phone ? (
            <ListRow
              icon={PhoneIcon}
              title={formatPhone(client.phone)}
              subtitle="Tocca per chiamare"
              onPress={() =>
                void callPhone(client.phone).then((ok) => {
                  if (!ok) {
                    feedback.toast('Da questo dispositivo non si può telefonare.', { tone: 'error' });
                  }
                })}
              testID="appointment-call"
            />
          ) : null}
        </CardList>
      </Section>

      <Section title="Nota">
        <TextField
          placeholder="Nessuna nota"
          accessibilityLabel="Nota"
          value={notes}
          onChangeText={setNotesDraft}
          multiline
          maxLength={500}
          testID="appointment-notes"
        />
        {notesChanged ? (
          <Button
            label="Salva la nota"
            variant="dark"
            size="compact"
            loading={busy === 'notes'}
            onPress={() =>
              void run(
                'notes',
                () => update({ id: appointmentId, notes }),
                () => {
                  setNotesDraft(null);
                  feedback.toast('Nota salvata');
                },
              )
            }
            style={styles.inlineAction}
            testID="appointment-save-notes"
          />
        ) : null}
      </Section>

      <View style={styles.actions}>
        {status === 'confirmed' ? (
          <>
            {started ? (
              <>
                <Button
                  label="Fatto"
                  icon={CheckIcon}
                  loading={busy === 'completed'}
                  onPress={() => void changeStatus('completed', 'Segnato come fatto')}
                  testID="appointment-completed"
                />
                <Button
                  label="Non si è presentato"
                  icon={UserXIcon}
                  variant="secondary"
                  loading={busy === 'no_show'}
                  onPress={() => void changeStatus('no_show', `Assenza segnata nella scheda di ${client.name}`)}
                  testID="appointment-no-show"
                />
              </>
            ) : null}
            <Button
              label="Sposta"
              icon={CalendarClockIcon}
              variant="secondary"
              onPress={() => router.push({ pathname: '/appointment/move', params: { id } })}
              testID="appointment-move"
            />
            <HoldButton
              label="Disdici"
              icon={XIcon}
              loading={busy === 'cancelled_by_shop'}
              onConfirm={() =>
                void changeStatus(
                  'cancelled_by_shop',
                  client.hasAccount
                    ? `Disdetto. A ${client.name} arriva un’email tra un minuto.`
                    : `Disdetto. ${client.name} non usa l’app: avvisa tu.`,
                )
              }
              testID="appointment-cancel"
            />
          </>
        ) : (
          <Button
            label={
              status === 'completed' || status === 'no_show'
                ? 'Ho sbagliato: torna confermato'
                : 'Rimetti in agenda'
            }
            icon={UndoIcon}
            variant="secondary"
            loading={busy === 'confirmed'}
            onPress={() =>
              void run(
                'confirmed',
                () => setStatus({ id: appointmentId, status: 'confirmed' }),
                () => feedback.toast('Appuntamento di nuovo confermato'),
              )
            }
            testID="appointment-restore"
          />
        )}
      </View>
      </Reveal>
    </Screen>
  );
}

/** L'appuntamento mentre arriva: stesse forme, senza contenuto. */
function AppointmentSkeleton() {
  return (
    <Skeleton label="Carico l’appuntamento" style={styles.content}>
      <Bone height={168} round={radius.card} />
      <View style={styles.skeletonGroup}>
        <Bone width={70} height={12} />
        <Bone height={124} round={radius.card} />
      </View>
      <View style={styles.skeletonGroup}>
        <Bone width={50} height={12} />
        <Bone height={52} round={radius.control} />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.xl },
  skeletonGroup: { gap: spacing.md },
  when: { gap: 2 },
  inlineAction: { alignSelf: 'flex-start' },
  // Il pulsante senza sfondo rientra del suo margine interno: così la scritta resta in colonna col testo sopra.
  textAction: { alignSelf: 'flex-start', marginLeft: -spacing.lg },
  actions: { gap: spacing.sm },
});
