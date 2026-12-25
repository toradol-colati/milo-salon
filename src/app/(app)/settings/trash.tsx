import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, HoldButton } from '@/components/button';
import { Card, CardListSkeleton, ListRow } from '@/components/card';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import {
  ArchiveRestoreIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  TrashIcon,
} from '@/components/icons';
import { Reveal } from '@/components/motion';
import { Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';
import { countAppointments } from '@/lib/appointments';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { useNow } from '@/lib/now';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { TRASH_DAYS } from '@shared/defaults';
import { formatDateTime } from '@shared/format';
import { formatPhone } from '@shared/phone';
import { DAY_MINUTES, MINUTE_MS, toShopTime } from '@shared/time';

/** "sparisce oggi", "sparisce domani", "sparisce tra 12 giorni" */
function describeExpiry(expiresAt: number, now: number): string {
  const days = Math.round((expiresAt - now) / (DAY_MINUTES * MINUTE_MS));
  if (days <= 0) return 'sparisce oggi';
  if (days === 1) return 'sparisce domani';
  return `sparisce tra ${days} giorni`;
}

export default function TrashScreen() {
  const feedback = useFeedback();
  const now = useNow();
  const items = useSessionQuery(api.trash.list, {});
  const restore = useMutation(api.trash.restore);
  const erase = useMutation(api.trash.erase);
  const [openId, setOpenId] = useState<Id<'trash'> | null>(null);
  const [busy, run] = useBusy();
  const [busyAction, setBusyAction] = useState<'restore' | 'erase' | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  const header = <ScreenHeader title="Cestino" />;
  if (items === undefined) {
    return (
      <Screen header={header}>
        <CardListSkeleton rows={3} label="Carico il cestino" />
      </Screen>
    );
  }

  const attempt = (action: 'restore' | 'erase', request: () => Promise<void>) =>
    run(async () => {
      setBusyAction(action);
      setFailure(null);
      try {
        await request();
        setOpenId(null);
      } catch (error) {
        setFailure(reportError(error));
      } finally {
        setBusyAction(null);
      }
    });

  const restoreItem = (id: Id<'trash'>, name: string) =>
    attempt('restore', async () => {
      const { clientId, cancelled } = await restore({ id });
      feedback.toast(
        cancelled === 0
          ? `${name} è di nuovo in rubrica`
          : `${name} è di nuovo in rubrica. ${cancelled === 1 ? '1 appuntamento torna disdetto' : `${cancelled} appuntamenti tornano disdetti`}: l’orario era stato dato ad altri.`,
        {
          action: {
            label: 'Apri',
            onPress: () => router.push({ pathname: '/client/[id]', params: { id: clientId } }),
          },
        },
      );
    });

  const eraseItem = (id: Id<'trash'>, name: string) =>
    attempt('erase', async () => {
      await erase({ id });
      feedback.toast(`${name} è stato cancellato per sempre`);
    });

  return (
    <Screen header={header}>
      <Reveal style={styles.stack}>
        {items.length === 0 ? (
          <EmptyState
            icon={TrashIcon}
            title="Il cestino è vuoto"
            message={`Una scheda eliminata resta qui ${TRASH_DAYS} giorni con i suoi appuntamenti, poi sparisce per sempre.`}
          />
        ) : (
          <AppText variant="small">
            {`Una scheda eliminata resta qui ${TRASH_DAYS} giorni con i suoi appuntamenti, poi sparisce per sempre. Tocca un nome per riprenderla o cancellarla subito.`}
          </AppText>
        )}
        {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
        {items.map((item) => {
          const open = item._id === openId;
          const Chevron = open ? ChevronUpIcon : ChevronDownIcon;
          return (
            <Card key={item._id} padded={false}>
              <ListRow
                title={item.name}
                subtitle={`${countAppointments(item.appointments)} · ${describeExpiry(item.expiresAt, now)}`}
                right={<Chevron color={colors.faint} size={20} />}
                onPress={() => {
                  setOpenId(open ? null : item._id);
                  setFailure(null);
                }}
                testID={`trash-${item.name}`}
              />
              {open ? (
                <Reveal style={styles.panel}>
                  <AppText variant="small">
                    {`Eliminato ${formatDateTime(item.deletedAt, toShopTime(now).year)}${item.phone ? ` · ${formatPhone(item.phone)}` : ''}`}
                  </AppText>
                  <Button
                    label="Rimetti in rubrica"
                    icon={ArchiveRestoreIcon}
                    variant="dark"
                    loading={busy && busyAction === 'restore'}
                    disabled={busy && busyAction !== 'restore'}
                    onPress={() => void restoreItem(item._id, item.name)}
                    testID="trash-restore"
                  />
                  <HoldButton
                    label="Cancella per sempre"
                    icon={TrashIcon}
                    loading={busy && busyAction === 'erase'}
                    disabled={busy && busyAction !== 'erase'}
                    onConfirm={() => void eraseItem(item._id, item.name)}
                    testID="trash-erase"
                  />
                </Reveal>
              ) : null}
            </Card>
          );
        })}
      </Reveal>
      {items.length === 100 ? (
        <View>
          <AppText variant="small">Sono mostrate le 100 schede eliminate più di recente.</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  panel: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
});
