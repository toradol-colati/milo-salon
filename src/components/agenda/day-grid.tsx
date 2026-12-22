import { Pressable, StyleSheet, View } from 'react-native';

import { BanIcon, CheckIcon } from '@/components/icons';
import { Bone, Skeleton } from '@/components/motion';
import { AppText } from '@/components/text';
import type { AgendaAppointment, AgendaBlock } from '@/lib/types';
import { colors, fonts, radius, spacing } from '@/theme';
import type { Id } from '@convex/_generated/dataModel';
import { clipToDay, closedRanges, type MinuteRange } from '@shared/agenda';
import { formatMinutes, formatTimeRange } from '@shared/format';
import type { OpeningBand } from '@shared/slots';
import { fromShopTime, type DateKey } from '@shared/time';

const HOUR_HEIGHT = 96;
const PX_PER_MINUTE = HOUR_HEIGHT / 60;
const GUTTER = 52;
const EDGE = 14;

/** Di quanto scorrere perché un certo orario sia poco sotto il bordo alto. */
export function dayGridOffset(window: MinuteRange, minutes: number): number {
  return Math.max(0, (minutes - window.start) * PX_PER_MINUTE - 48);
}

type Props = {
  dateKey: DateKey;
  window: MinuteRange;
  /** Fasce di apertura di questo giorno della settimana. */
  bands: OpeningBand[];
  appointments: AgendaAppointment[];
  blocks: AgendaBlock[];
  /** Minuti dalla mezzanotte di adesso, se il giorno mostrato è oggi. */
  nowMinutes: number | null;
  /** Ogni quanti minuti c'è un orario toccabile. */
  tapStepMinutes: number;
  onPressSlot: (start: number) => void;
  onLongPressSlot: (start: number) => void;
  onPressAppointment: (id: Id<'appointments'>) => void;
  onPressBlock: (block: AgendaBlock) => void;
};

/** La giornata in colonna: l'altezza di ogni riquadro è proporzionale alla durata. */
export function DayGrid({
  dateKey,
  window,
  bands,
  appointments,
  blocks,
  nowMinutes,
  tapStepMinutes,
  onPressSlot,
  onLongPressSlot,
  onPressAppointment,
  onPressBlock,
}: Props) {
  const top = (minutes: number) => (minutes - window.start) * PX_PER_MINUTE;
  const height = top(window.end);

  const hours: number[] = [];
  for (let minutes = window.start; minutes <= window.end; minutes += 60) hours.push(minutes);
  const slots: number[] = [];
  for (let minutes = window.start; minutes < window.end; minutes += tapStepMinutes) slots.push(minutes);

  return (
    <View style={[styles.grid, { height: height + EDGE * 2 }]}>
      <View style={{ height }}>
        {closedRanges(bands, window).map((range) => (
          <View
            key={range.start}
            style={[styles.closed, { top: top(range.start), height: top(range.end) - top(range.start) }]}
          />
        ))}

        {hours.map((minutes) => (
          <View key={minutes} pointerEvents="none" style={[styles.hour, { top: top(minutes) }]}>
            <AppText style={styles.hourLabel}>{formatMinutes(minutes)}</AppText>
            <View style={styles.hourLine} />
          </View>
        ))}

        {slots.map((minutes) => (
          <Pressable
            key={minutes}
            accessibilityRole="button"
            accessibilityLabel={`${formatMinutes(minutes)}, nuovo appuntamento`}
            accessibilityHint="Tieni premuto per bloccare questo orario"
            delayLongPress={350}
            onPress={() => onPressSlot(fromShopTime(dateKey, minutes))}
            onLongPress={() => onLongPressSlot(fromShopTime(dateKey, minutes))}
            testID={`grid-slot-${formatMinutes(minutes)}`}
            style={({ pressed }) => [
              styles.slot,
              { top: top(minutes), height: tapStepMinutes * PX_PER_MINUTE },
              pressed ? styles.slotPressed : null,
            ]}
          />
        ))}

        {blocks.map((block) => {
          const range = clipToDay(block, dateKey);
          if (range === null) return null;
          const start = Math.max(range.start, window.start);
          const end = Math.min(range.end, window.end);
          if (end <= start) return null;
          return (
            <Pressable
              key={block._id}
              accessibilityRole="button"
              accessibilityLabel={`Blocco${block.reason ? `: ${block.reason}` : ''}`}
              onPress={() => onPressBlock(block)}
              style={({ pressed }) => [
                styles.block,
                { top: top(start) + 1, height: top(end) - top(start) - 2 },
                pressed ? styles.cardPressed : null,
              ]}>
              <BanIcon color={colors.muted} size={14} strokeWidth={2.25} />
              <AppText variant="caption" numberOfLines={1} style={styles.blockLabel}>
                {block.reason ?? 'Bloccato'}
              </AppText>
            </Pressable>
          );
        })}

        {appointments.map((appointment) => {
          const range = clipToDay(appointment, dateKey);
          if (range === null) return null;
          const cardHeight = Math.max(top(range.end) - top(range.start) - 2, 24);
          const compact = cardHeight < 44;
          const tones = statusTones[appointment.status === 'confirmed' ? 'confirmed' : appointment.status === 'no_show' ? 'no_show' : 'completed'];
          const timeRange = formatTimeRange(appointment.start, appointment.end);
          return (
            <Pressable
              key={appointment._id}
              accessibilityRole="button"
              accessibilityLabel={`${appointment.clientName}, ${appointment.serviceName}, ${timeRange}`}
              onPress={() => onPressAppointment(appointment._id)}
              testID={`appointment-${appointment.clientName}`}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.card,
                {
                  top: top(range.start) + 1,
                  height: cardHeight,
                  backgroundColor: tones.background,
                },
                hovered ? styles.cardHovered : null,
                { borderLeftColor: tones.bar },
                compact ? styles.cardCompact : null,
                pressed ? styles.cardPressed : null,
              ]}>
              <View style={[styles.cardText, compact ? styles.cardTextCompact : null]}>
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.cardName,
                    compact ? styles.cardNameCompact : null,
                    appointment.status === 'no_show' ? styles.struck : null,
                  ]}>
                  {appointment.clientName}
                </AppText>
                <AppText variant="caption" numberOfLines={1} style={compact ? styles.cardDetailCompact : null}>
                  {compact ? appointment.serviceName : `${timeRange} · ${appointment.serviceName}`}
                </AppText>
              </View>
              {appointment.status === 'completed' ? (
                <CheckIcon color={colors.green} size={16} strokeWidth={2.5} />
              ) : appointment.status === 'no_show' ? (
                <AppText variant="caption" color={colors.danger}>
                  Assente
                </AppText>
              ) : appointment.clientNoShowCount > 0 ? (
                <View style={styles.dot} />
              ) : null}
            </Pressable>
          );
        })}

        {nowMinutes !== null && nowMinutes >= window.start && nowMinutes <= window.end ? (
          <View pointerEvents="none" style={[styles.now, { top: top(nowMinutes) - 5 }]}>
            <View style={styles.nowDot} />
            <View style={styles.nowLine} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Dove stanno le sagome: ora di inizio e durata in minuti, a partire dalla prima riga. */
const SKELETON_CARDS = [
  { start: 30, minutes: 45 },
  { start: 105, minutes: 30 },
  { start: 180, minutes: 30 },
  { start: 225, minutes: 45 },
  { start: 330, minutes: 30 },
];

/** La giornata mentre arriva: le righe delle ore e qualche sagoma al posto degli appuntamenti. */
export function DayGridSkeleton() {
  const hours = [0, 1, 2, 3, 4, 5, 6];
  return (
    <Skeleton label="Carico l’agenda" style={[styles.grid, { height: hours.length * HOUR_HEIGHT }]}>
      {hours.map((hour) => (
        <View key={hour} style={[styles.hour, { top: EDGE + hour * HOUR_HEIGHT }]}>
          <View style={styles.skeletonHour}>
            <Bone width={30} height={10} />
          </View>
          <View style={styles.hourLine} />
        </View>
      ))}
      {SKELETON_CARDS.map((card) => (
        <Bone
          key={card.start}
          height={card.minutes * PX_PER_MINUTE - 2}
          style={[styles.skeletonCard, { top: EDGE + card.start * PX_PER_MINUTE + 1 }]}
        />
      ))}
    </Skeleton>
  );
}

const statusTones = {
  confirmed: { background: colors.surface, bar: colors.accent },
  completed: { background: colors.greenTint, bar: colors.green },
  no_show: { background: colors.dangerTint, bar: colors.danger },
};

const styles = StyleSheet.create({
  grid: { paddingVertical: EDGE },
  closed: { position: 'absolute', left: GUTTER, right: 0, backgroundColor: colors.sunken },
  hour: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 16,
    marginTop: -8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  hourLabel: {
    width: GUTTER - spacing.sm,
    textAlign: 'right',
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  hourLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.sm },
  slot: { position: 'absolute', left: GUTTER, right: 0 },
  slotPressed: { backgroundColor: colors.accentTint },
  block: {
    position: 'absolute',
    left: GUTTER + 2,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingTop: 5,
    borderRadius: radius.block,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.faint,
    backgroundColor: colors.blocked,
    overflow: 'hidden',
  },
  blockLabel: { flex: 1 },
  card: {
    position: 'absolute',
    left: GUTTER + 2,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.block,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    overflow: 'hidden',
  },
  cardCompact: { paddingVertical: 0 },
  cardPressed: { opacity: 0.7 },
  cardHovered: { borderColor: colors.faint },
  cardText: { flex: 1, minWidth: 0 },
  cardName: { fontFamily: fonts.bodySemiBold, fontSize: 15, lineHeight: 19, color: colors.inkStrong },
  cardTextCompact: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  cardNameCompact: { flexShrink: 1 },
  cardDetailCompact: { flexShrink: 2 },
  struck: { textDecorationLine: 'line-through', color: colors.muted },
  dot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.danger },
  now: {
    position: 'absolute',
    left: GUTTER - 5,
    right: 0,
    height: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  nowDot: { width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.accent },
  nowLine: { flex: 1, height: 2, backgroundColor: colors.accent },
  skeletonHour: { width: GUTTER - spacing.sm, alignItems: 'flex-end' },
  skeletonCard: { position: 'absolute', left: GUTTER + 2, right: spacing.md, width: undefined },
});
