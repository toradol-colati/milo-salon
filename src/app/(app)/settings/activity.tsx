import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardListSkeleton } from '@/components/card';
import { EmptyState } from '@/components/feedback';
import { HistoryIcon } from '@/components/icons';
import { Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';
import { useSessionPaginatedQuery } from '@/lib/convex';
import { useNow } from '@/lib/now';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatDateLong, formatTime } from '@shared/format';
import { addDays, dateKeyOf, type DateKey } from '@shared/time';

/** Quante righe del registro arrivano per volta. */
const PAGE_SIZE = 40;

type Entry = { _id: string; at: number; actor: string; text: string };
type Row = { kind: 'day'; key: string; label: string } | ({ kind: 'entry'; key: string } & Entry);

function dayLabel(day: DateKey, today: DateKey): string {
  if (day === today) return 'Oggi';
  if (day === addDays(today, -1)) return 'Ieri';
  return formatDateLong(day);
}

/** Le righe del registro con, prima di ogni giorno nuovo, la sua intestazione. */
function withDays(entries: Entry[], today: DateKey): Row[] {
  const rows: Row[] = [];
  let lastDay: DateKey | null = null;
  for (const entry of entries) {
    const day = dateKeyOf(entry.at);
    if (day !== lastDay) {
      rows.push({ kind: 'day', key: `day-${day}`, label: dayLabel(day, today) });
      lastDay = day;
    }
    rows.push({ kind: 'entry', key: entry._id, ...entry });
  }
  return rows;
}

export default function ActivityScreen() {
  const insets = useSafeAreaInsets();
  const today = dateKeyOf(useNow());
  const { results, status, loadMore } = useSessionPaginatedQuery(api.audit.list, {}, PAGE_SIZE);

  const header = (
    <ScreenHeader title="Registro delle attività" subtitle="Chi ha fatto cosa, e quando" />
  );
  if (status === 'LoadingFirstPage') {
    return (
      <Screen header={header}>
        <CardListSkeleton rows={7} label="Carico il registro" />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <FlatList
        data={withDays(results, today)}
        keyExtractor={(row) => row.key}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (status === 'CanLoadMore') loadMore(PAGE_SIZE);
        }}
        ListEmptyComponent={
          <EmptyState
            icon={HistoryIcon}
            title="Ancora niente da mostrare"
            message="Qui compaiono gli accessi e ogni modifica ad appuntamenti, clienti e impostazioni."
          />
        }
        ListFooterComponent={
          status === 'LoadingMore' ? (
            <AppText variant="small" style={styles.footer}>
              Carico le attività precedenti…
            </AppText>
          ) : status === 'Exhausted' && results.length > 0 ? (
            <AppText variant="small" style={styles.footer}>
              Il registro conserva un anno di attività.
            </AppText>
          ) : undefined
        }
        renderItem={({ item }) =>
          item.kind === 'day' ? (
            <AppText accessibilityRole="header" variant="overline" style={styles.day}>
              {item.label}
            </AppText>
          ) : (
            <View style={styles.entry} testID="activity-entry">
              <AppText variant="number" style={styles.time}>
                {formatTime(item.at)}
              </AppText>
              <View style={styles.entryText}>
                <AppText>{item.text}</AppText>
                <AppText variant="caption">{item.actor}</AppText>
              </View>
            </View>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
  },
  day: { paddingTop: spacing.xl, paddingBottom: spacing.sm },
  entry: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  time: { width: 46, color: colors.muted },
  entryText: { flex: 1, gap: 2 },
  footer: { textAlign: 'center', paddingTop: spacing.xl },
});
