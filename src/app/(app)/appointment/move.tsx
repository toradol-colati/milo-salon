import { useMutation } from 'convex/react';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/button';
import { MonthCalendar } from '@/components/calendar';
import { Card } from '@/components/card';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { FormSkeleton } from '@/components/fields';
import { CalendarOffIcon } from '@/components/icons';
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
import { formatDateLong, formatTimeRange } from '@shared/format';
import { dateKeyOf, MINUTE_MS, type DateKey } from '@shared/time';

export default function MoveAppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const appointmentId = id as Id<'appointments'>;
  const now = useNow();
  const feedback = useFeedback();
  const appointment = useSessionQuery(api.appointments.get, { id: appointmentId });
  const reschedule = useMutation(api.appointments.reschedule);

  const [chosenDate, setChosenDate] = useState<DateKey | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const header = <ScreenHeader title="Sposta appuntamento" leading="close" />;
  if (appointment === undefined) {
    return (
      <Screen header={header}>
        <FormSkeleton label="Preparo il modulo" />
      </Screen>
    );
  }
  if (appointment === null || appointment.status !== 'confirmed') {
    return (
      <Screen header={header}>
        <EmptyState
          icon={CalendarOffIcon}
          title="Non si può spostare"
          message="Si spostano solo gli appuntamenti confermati."
          action={<Button label="Chiudi" variant="secondary" onPress={goBack} />}
        />
      </Screen>
    );
  }

  const duration = appointment.end - appointment.start;
  const dateKey = chosenDate ?? dateKeyOf(appointment.start);
  const needsConfirmation = failure?.code === 'OUTSIDE_HOURS' || failure?.code === 'BLOCKED';

  const save = (force: boolean) =>
    runSave(async () => {
      if (start === null) return;
      setFailure(null);
      try {
        await reschedule({ id: appointmentId, start, force: force || undefined });
        showAgendaDate(dateKeyOf(start), 'day');
        feedback.toast('Appuntamento spostato');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={header}
      footer={
        <>
          {failure ? (
            <Notice
              tone={needsConfirmation ? 'warning' : 'danger'}
              title={needsConfirmation ? failure.message : undefined}
              actions={
                needsConfirmation ? (
                  <Button
                    label="Sposta comunque"
                    variant="dark"
                    size="compact"
                    loading={saving}
                    onPress={() => void save(true)}
                  />
                ) : undefined
              }>
              {needsConfirmation ? 'Puoi spostarlo lo stesso: decidi tu.' : failure.message}
            </Notice>
          ) : null}
          {start !== null ? (
            <AppText variant="small" style={{ textAlign: 'center' }}>
              Nuovo orario: {formatDateLong(dateKeyOf(start)).toLowerCase()},{' '}
              {formatTimeRange(start, start + duration)}
            </AppText>
          ) : null}
          <Button
            label="Sposta qui"
            disabled={start === null || start === appointment.start}
            loading={saving && !needsConfirmation}
            onPress={() => void save(false)}
            testID="move-save"
          />
        </>
      }>
      <Card>
        <AppText variant="bodyStrong">{appointment.client.name}</AppText>
        <AppText variant="small">
          Adesso: {formatDateLong(dateKeyOf(appointment.start)).toLowerCase()},{' '}
          {formatTimeRange(appointment.start, appointment.end)} · {appointment.service.name}
        </AppText>
      </Card>

      <Section title="Nuovo giorno">
        <Card>
          <MonthCalendar
            value={dateKey}
            today={dateKeyOf(now)}
            onChange={(selected) => {
              setChosenDate(selected);
              setStart(null);
              setFailure(null);
            }}
          />
        </Card>
      </Section>

      <Section title={`Orari liberi · ${formatDateLong(dateKey).toLowerCase()}`}>
        <SlotPicker
          key={dateKey}
          dateKey={dateKey}
          durationMinutes={duration / MINUTE_MS}
          value={start}
          now={now}
          excludeAppointmentId={appointmentId}
          onChange={(selected) => {
            setStart(selected);
            setFailure(null);
          }}
        />
      </Section>
    </Screen>
  );
}
