import { Pressable, StyleSheet, View } from 'react-native';

import { Bone, Skeleton } from '@/components/motion';
import { AppText } from '@/components/text';
import type { AgendaAppointment, AgendaBlock } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';
import type { Id } from '@convex/_generated/dataModel';
import { clipToDay, closedRanges, type MinuteRange } from '@shared/agenda';
import { formatDateLong, formatTime, WEEKDAYS_SHORT } from '@shared/format';
import type { WeeklyHours } from '@shared/slots';
import { addDays, type DateKey } from '@shared/time';

const HOUR_HEIGHT = 54;
const PX_PER_MINUTE = HOUR_HEIGHT / 60;
const GUTTER = 30;
const EDGE = 10;

type Props = {
  weekStart: DateKey;
  today: DateKey;
  window: MinuteRange;
  weeklyHours: WeeklyHours;
  appointments: AgendaAppointment[];
  blocks: AgendaBlock[];
  nowMinutes: number;
  onPressDay: (dateKey: DateKey) => void;
  onPressAppointment: (id: Id<'appointments'>) => void;
};

/** Intestazione con i sette giorni, allineata alle colonne della griglia. */
export function WeekHeader({
  weekStart,
  today,
  onPressDay,
}: Pick<Props, 'weekStart' | 'today' | 'onPressDay'>) {
  return (
    <View style={styles.header}>
      <View style={{ width: GUTTER }} />
      {WEEKDAYS_SHORT.map((weekday, index) => {
        const dateKey = addDays(weekStart, index);
        const isToday = dateKey === today;
        return (
          <Pressable
            key={dateKey}
            accessibilityRole="button"
            accessibilityLabel={`Apri ${formatDateLong(dateKey)}`}
            onPress={() => onPressDay(dateKey)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.headerDay,
              pressed || hovered ? styles.headerDayPressed : null,
            ]}>
            <AppText variant="caption" color={isToday ? colors.accentText : colors.faint}>
              {weekday}
            </AppText>
            <AppText style={[styles.headerNumber, isToday ? styles.headerNumberToday : null]}>
              {Number(dateKey.slice(8))}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** La settimana in sette colonne strette: serve a vedere a colpo d'occhio dove c'è posto. */
export function WeekGrid({
  weekStart,
  today,
  window,
  weeklyHours,
  appointments,
  blocks,
  nowMinutes,
  onPressDay,
  onPressAppointment,
}: Props) {
  const top = (minutes: number) => (minutes - window.start) * PX_PER_MINUTE;
  const height = top(window.end);
  const hours: number[] = [];
  for (let minutes = window.start; minutes <= window.end; minutes += 60) hours.push(minutes);

  return (
    <View style={[styles.grid, { height: height + EDGE * 2 }]}>
      <View style={[styles.row, { height }]}>
        <View style={{ width: GUTTER }}>
          {hours.map((minutes) => (
            <AppText key={minutes} style={[styles.hourLabel, { top: top(minutes) - 7 }]}>
              {minutes / 60}
            </AppText>
          ))}
        </View>
        {weeklyHours.map((bands, index) => {
          const dateKey = addDays(weekStart, index);
          return (
            <View key={dateKey} style={styles.column}>
              {closedRanges(bands, window).map((range) => (
                <View
                  key={range.start}
                  style={[styles.closed, { top: top(range.start), height: top(range.end) - top(range.start) }]}
                />
              ))}
              {hours.map((minutes) => (
                <View key={minutes} style={[styles.hourLine, { top: top(minutes) }]} />
              ))}
              {/* Tutta la colonna apre il giorno; gli appuntamenti, sopra, aprono il loro dettaglio. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Apri ${formatDateLong(dateKey)}`}
                onPress={() => onPressDay(dateKey)}
                testID={`week-column-${dateKey}`}
                style={({ pressed }) => [styles.columnTarget, pressed ? styles.columnPressed : null]}
              />
              {blocks.map((block) => {
                const range = clipToDay(block, dateKey);
                if (range === null) return null;
                const start = Math.max(range.start, window.start);
                const end = Math.min(range.end, window.end);
                if (end <= start) return null;
                return (
                  <View
                    key={block._id}
                    pointerEvents="none"
                    style={[styles.block, { top: top(start) + 1, height: top(end) - top(start) - 2 }]}
                  />
                );
              })}
              {appointments.map((appointment) => {
                const range = clipToDay(appointment, dateKey);
                if (range === null) return null;
                const cardHeight = Math.max(top(range.end) - top(range.start) - 1, 14);
                const tone =
                  appointment.status === 'completed'
                    ? styles.cardCompleted
                    : appointment.status === 'no_show'
                      ? styles.cardNoShow
                      : null;
                return (
                  <Pressable
                    key={appointment._id}
                    accessibilityRole="button"
                    accessibilityLabel={`${appointment.clientName}, ${formatTime(appointment.start)}`}
                    onPress={() => onPressAppointment(appointment._id)}
                    style={({ pressed }) => [
                      styles.card,
                      tone,
                      { top: top(range.start), height: cardHeight },
                      pressed ? styles.cardPressed : null,
                    ]}>
                    <AppText numberOfLines={1} ellipsizeMode="clip" style={styles.cardName}>
                      {appointment.clientName.split(' ')[0]}
                    </AppText>
                    {cardHeight >= 32 ? (
                      <AppText numberOfLines={1} style={styles.cardTime}>
                        {formatTime(appointment.start)}
                      </AppText>
                    ) : null}
                  </Pressable>
                );
              })}
              {dateKey === today && nowMinutes >= window.start && nowMinutes <= window.end ? (
                <View pointerEvents="none" style={[styles.now, { top: top(nowMinutes) - 1 }]} />
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Dove stanno le sagome in ogni colonna: ora di inizio e durata in minuti. */
const SKELETON_COLUMNS = [
  [20, 45, 150, 30, 300, 45],
  [60, 30, 120, 45, 260, 30],
  [30, 30, 180, 45, 330, 30],
  [90, 45, 210, 30, 290, 45],
  [20, 30, 140, 30, 240, 45],
  [70, 45, 190, 30],
  [],
];

/** La settimana mentre arriva: sette colonne con qualche sagoma. */
export function WeekGridSkeleton() {
  const height = 7 * HOUR_HEIGHT;
  return (
    <Skeleton label="Carico l’agenda" style={[styles.grid, { height: height + EDGE * 2 }]}>
      <View style={[styles.row, { height }]}>
        <View style={{ width: GUTTER }} />
        {SKELETON_COLUMNS.map((cards, column) => (
          <View key={column} style={styles.column}>
            {cards.map((start, index) =>
              index % 2 === 0 ? (
                <Bone
                  key={start}
                  height={cards[index + 1] * PX_PER_MINUTE - 1}
                  round={radius.block / 2}
                  style={[styles.skeletonCard, { top: start * PX_PER_MINUTE }]}
                />
              ) : null,
            )}
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  skeletonCard: { position: 'absolute', left: 1, right: 1, width: undefined },
  header: { flexDirection: 'row', paddingRight: 4 },
  headerDay: { flex: 1, alignItems: 'center', paddingVertical: 4, gap: 1, borderRadius: radius.block },
  headerDayPressed: { backgroundColor: colors.sunken },
  headerNumber: { fontFamily: fonts.bodyMedium, fontSize: 16, lineHeight: 20, color: colors.inkStrong },
  headerNumberToday: { fontFamily: fonts.bodySemiBold, color: colors.accentText },
  grid: { paddingVertical: EDGE, paddingRight: 4 },
  row: { flexDirection: 'row' },
  hourLabel: {
    position: 'absolute',
    right: 5,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.muted,
  },
  column: {
    flex: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.border,
    overflow: 'hidden',
  },
  closed: { position: 'absolute', left: 0, right: 0, backgroundColor: colors.sunken },
  columnTarget: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  columnPressed: { backgroundColor: colors.accentTint, opacity: 0.6 },
  hourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  block: {
    position: 'absolute',
    left: 1,
    right: 1,
    borderRadius: radius.block / 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.faint,
    backgroundColor: colors.blocked,
  },
  card: {
    position: 'absolute',
    left: 1,
    right: 1,
    paddingHorizontal: 3,
    borderRadius: radius.block / 2,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardPressed: { opacity: 0.6 },
  cardCompleted: { backgroundColor: colors.greenTint, borderLeftColor: colors.green },
  cardNoShow: { backgroundColor: colors.dangerTint, borderLeftColor: colors.danger },
  cardName: { fontFamily: fonts.bodySemiBold, fontSize: 10, lineHeight: 13, color: colors.inkStrong },
  cardTime: { fontFamily: fonts.body, fontSize: 9.5, lineHeight: 12, color: colors.muted },
  now: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: colors.accent, borderRadius: radius.pill },
});
