import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { CardList, CardListSkeleton, ListRow } from '@/components/card';
import { EmptyState, useFeedback } from '@/components/feedback';
import { CalendarOffIcon, ClockIcon, TrashIcon } from '@/components/icons';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { useSessionQuery } from '@/lib/convex';
import { reportError } from '@/lib/errors';
import { useNow } from '@/lib/now';
import type { AgendaBlock } from '@/lib/types';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatDateLong, formatDateSpan, formatTimeRange } from '@shared/format';
import { dateKeyOf, dayBounds, diffDays } from '@shared/time';

/** "Giovedì 24 dicembre · 12:00 – 13:00", oppure "24 – 27 dicembre · 4 giorni". */
function describeBlock(block: AgendaBlock): string {
  const firstDay = dateKeyOf(block.start);
  // La fine è esclusa: un blocco fino a mezzanotte finisce il giorno prima.
  const lastDay = dateKeyOf(block.end - 1);
  if (!block.allDay) {
    return firstDay === lastDay
      ? `${formatDateLong(firstDay)} · ${formatTimeRange(block.start, block.end)}`
      : `${formatDateSpan(firstDay, lastDay)} · dalle ${formatTimeRange(block.start, block.end)}`;
  }
  if (firstDay === lastDay) return `${formatDateLong(firstDay)} · tutto il giorno`;
  return `${formatDateSpan(firstDay, lastDay)} · ${diffDays(firstDay, lastDay) + 1} giorni`;
}

export default function BlocksScreen() {
  const now = useNow();
  const feedback = useFeedback();
  // Dall'inizio di oggi: l'argomento resta fermo per tutta la giornata.
  const blocks = useSessionQuery(api.blocks.list, { from: dayBounds(dateKeyOf(now)).start });
  const removeBlock = useMutation(api.blocks.remove);
  const createBlock = useMutation(api.blocks.create);

  const fail = (error: unknown) => feedback.toast(reportError(error).message, { tone: 'error' });

  /** Toglie la chiusura subito: «Annulla» la rimette com'era, senza toccare gli appuntamenti. */
  async function remove(block: AgendaBlock) {
    try {
      await removeBlock({ id: block._id });
      feedback.toast('Chiusura tolta: l’orario torna libero', {
        action: {
          label: 'Annulla',
          onPress: () => {
            createBlock({
              start: block.start,
              end: block.end,
              allDay: block.allDay,
              reason: block.reason,
              cancelAppointments: false,
            }).then(() => feedback.toast('Chiusura rimessa'), fail);
          },
        },
      });
    } catch (error) {
      fail(error);
    }
  }

  return (
    <Screen bottomInset={false} header={<ScreenHeader title="Chiusure" leading="none" />}>
      <View style={styles.actions}>
        <Button
          label="Blocca alcune ore"
          icon={ClockIcon}
          variant="secondary"
          onPress={() => router.push({ pathname: '/block/new', params: { mode: 'hours' } })}
          testID="blocks-new-hours"
        />
        <Button
          label="Ferie o giorni di chiusura"
          icon={CalendarOffIcon}
          variant="secondary"
          onPress={() => router.push({ pathname: '/block/new', params: { mode: 'days' } })}
          testID="blocks-new-days"
        />
      </View>

      {blocks === undefined ? (
        <CardListSkeleton rows={3} label="Carico le chiusure" />
      ) : blocks.length === 0 ? (
        <EmptyState
          icon={CalendarOffIcon}
          title="Nessuna chiusura in programma"
          message="Qui trovi pause, impegni e ferie. Nei periodi bloccati non si prendono appuntamenti."
        />
      ) : (
        <Section title="In programma">
          <CardList>
            {blocks.map((block) => (
              <ListRow
                key={block._id}
                title={block.reason ?? (block.allDay ? 'Chiuso' : 'Orario bloccato')}
                subtitle={describeBlock(block)}
                right={
                  <IconButton
                    icon={TrashIcon}
                    label="Togli questa chiusura"
                    color={colors.danger}
                    onPress={() => void remove(block)}
                    testID={`block-remove-${block.reason ?? 'senza-motivo'}`}
                  />
                }
              />
            ))}
          </CardList>
        </Section>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
});
