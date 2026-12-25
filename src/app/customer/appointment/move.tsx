import { useMutation } from 'convex/react';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { AvailabilityPicker } from '@/components/availability-picker';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { FormSkeleton } from '@/components/fields';
import { CalendarOffIcon } from '@/components/icons';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { usePublicQuery, useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { useNow } from '@/lib/now';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatDateLong, formatTime } from '@shared/format';
import { dateKeyOf } from '@shared/time';

const describe = (start: number) =>
  `${formatDateLong(dateKeyOf(start)).toLowerCase()} alle ${formatTime(start)}`;

export default function CustomerMoveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const appointmentId = id as Id<'appointments'>;
  const now = useNow();
  const feedback = useFeedback();
  const appointment = useSessionQuery(api.booking.get, { id: appointmentId });
  const shop = usePublicQuery(api.booking.shop);
  const move = useMutation(api.booking.move);
  const [start, setStart] = useState<number | null>(null);
  const [saving, run] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const header = <ScreenHeader title="Sposta appuntamento" leading="close" />;
  if (appointment === undefined || shop === undefined) {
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
          message="Questo appuntamento non è più in programma."
          action={<Button label="Chiudi" variant="secondary" onPress={goBack} />}
        />
      </Screen>
    );
  }

  const save = () =>
    run(async () => {
      if (start === null) return;
      setFailure(null);
      try {
        await move({ id: appointmentId, start });
        goBack();
        feedback.toast('Appuntamento spostato');
      } catch (error) {
        const refused = reportError(error);
        setFailure(refused);
        if (refused.code === 'OVERLAP') setStart(null);
      }
    });

  return (
    <Screen
      header={header}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          {start !== null ? (
            <AppText variant="small" style={{ textAlign: 'center' }}>
              Nuovo orario: {describe(start)}
            </AppText>
          ) : null}
          <Button
            label="Sposta qui"
            disabled={start === null || start === appointment.start}
            loading={saving}
            onPress={() => void save()}
            testID="customer-move-save"
          />
        </>
      }>
      <Card>
        <AppText variant="bodyStrong">{appointment.serviceName}</AppText>
        <AppText variant="small">Adesso: {describe(appointment.start)}</AppText>
      </Card>
      <Section title="Nuovo giorno e ora">
        <AvailabilityPicker
          source={{ appointmentId }}
          rules={shop}
          now={now}
          value={start}
          onChange={(next) => {
            setStart(next);
            setFailure(null);
          }}
        />
      </Section>
    </Screen>
  );
}
