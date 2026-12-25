import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, HoldButton } from '@/components/button';
import { Badge, Card } from '@/components/card';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { CalendarClockIcon, CalendarOffIcon, PhoneIcon, XIcon } from '@/components/icons';
import { Bone, Reveal, Skeleton } from '@/components/motion';
import { goBack, Screen, ScreenHeader } from '@/components/screen';
import { ShopContacts, useCallShop } from '@/components/shop-card';
import { AppText } from '@/components/text';
import { usePublicQuery, useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { useNow } from '@/lib/now';
import { radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { canStillChange } from '@shared/booking';
import { formatDateLong, formatDuration, formatTimeRange } from '@shared/format';
import { dateKeyOf } from '@shared/time';

export default function CustomerAppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const feedback = useFeedback();
  const callShop = useCallShop();
  const appointment = useSessionQuery(api.booking.get, { id: id as Id<'appointments'> });
  const shop = usePublicQuery(api.booking.shop);
  const cancel = useMutation(api.booking.cancel);
  const [busy, run] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const header = <ScreenHeader title="Appuntamento" />;
  if (appointment === undefined || shop === undefined) {
    return (
      <Screen header={header}>
        <Skeleton label="Carico l’appuntamento" style={styles.content}>
          <Bone height={150} round={radius.card} />
          <Bone height={52} round={radius.pill} />
        </Skeleton>
      </Screen>
    );
  }
  if (appointment === null) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={CalendarOffIcon}
          title="Appuntamento non trovato"
          action={<Button label="Torna indietro" variant="secondary" onPress={goBack} />}
        />
      </Screen>
    );
  }

  const confirmed = appointment.status === 'confirmed';
  const changeable = confirmed && canStillChange(appointment.start, now, shop);

  const remove = () =>
    run(async () => {
      setFailure(null);
      try {
        await cancel({ id: appointment._id });
        goBack();
        feedback.toast('Appuntamento disdetto');
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen header={header}>
      <Reveal style={styles.content}>
        <Card>
          <Badge
            label={confirmed ? (appointment.end <= now ? 'Passato' : 'Confermato') : 'Non più in programma'}
            tone={confirmed && appointment.end > now ? 'accent' : 'neutral'}
          />
          <View>
            <AppText variant="display">{formatTimeRange(appointment.start, appointment.end)}</AppText>
            <AppText variant="subheading">{formatDateLong(dateKeyOf(appointment.start))}</AppText>
            <AppText>{appointment.serviceName}</AppText>
          </View>
        </Card>

        {failure ? <Notice tone="danger">{failure.message}</Notice> : null}

        {changeable ? (
          <View style={styles.actions}>
            {shop.open ? (
              <Button
                label="Sposta"
                icon={CalendarClockIcon}
                variant="secondary"
                onPress={() => router.push({ pathname: '/customer/appointment/move', params: { id } })}
                testID="customer-move"
              />
            ) : null}
            <HoldButton
              label="Disdici"
              icon={XIcon}
              loading={busy}
              onConfirm={() => void remove()}
              testID="customer-cancel"
            />
          </View>
        ) : confirmed && appointment.start > now ? (
          <Notice
            title="Per cambiarlo chiama il negozio"
            actions={
              shop.phone ? (
                <Button
                  label="Chiama"
                  icon={PhoneIcon}
                  variant="dark"
                  size="compact"
                  onPress={() => callShop(shop.phone)}
                />
              ) : undefined
            }>
            {`Dall’app si sposta o si disdice fino a ${formatDuration(shop.cancellationNoticeMinutes)} prima.`}
          </Notice>
        ) : null}

        <ShopContacts shop={shop} />
      </Reveal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.xl },
  actions: { gap: spacing.sm },
});
