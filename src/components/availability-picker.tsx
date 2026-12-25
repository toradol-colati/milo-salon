import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { usePublicQuery, useSessionQuery } from '@/lib/convex';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { earliestStart, lastBookableDay, type BookingRules } from '@shared/booking';
import { capitalize, formatDateLong, formatTime, formatWeekRange } from '@shared/format';
import { addDays, dateKeyOf, startOfWeek, toShopTime, type DateKey } from '@shared/time';

import { WeekStrip } from './agenda/week-strip';
import { Button, IconButton } from './button';
import { Chip, ChipGroup } from './fields';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';
import { Bone, Reveal, Skeleton } from './motion';
import { AppText } from './text';

/** Gli orari per un servizio nuovo, oppure quelli in cui si può spostare un appuntamento. */
export type SlotSource = { serviceId: Id<'services'> } | { appointmentId: Id<'appointments'> };

/** Gli orari liberi della settimana che comincia da quel lunedì. `null`: non serve ancora. */
function useFreeDays(source: SlotSource, weekStart: DateKey | null) {
  const week = weekStart === null ? null : { from: weekStart, days: 7 };
  const forService = usePublicQuery(
    api.booking.slots,
    'serviceId' in source && week ? { serviceId: source.serviceId, ...week } : 'skip',
  );
  const forMove = useSessionQuery(
    api.booking.slotsForMove,
    'appointmentId' in source && week ? { id: source.appointmentId, ...week } : 'skip',
  );
  return forService ?? forMove;
}

type Props = {
  source: SlotSource;
  rules: BookingRules;
  now: number;
  value: number | null;
  onChange: (start: number | null) => void;
};

const AFTERNOON = 13 * 60;

/** Il cliente sceglie giorno e ora tra quelli liberi, una settimana alla volta. */
export function AvailabilityPicker({ source, rules, now, value, onChange }: Props) {
  const today = dateKeyOf(now);
  const firstWeek = startOfWeek(today);
  const lastWeek = startOfWeek(lastBookableDay(now, rules));
  const [weekStart, setWeekStart] = useState(startOfWeek(value === null ? today : dateKeyOf(value)));
  /** Il giorno toccato; finché non se ne tocca uno vale il primo con posto. */
  const [chosenDay, setChosenDay] = useState<DateKey | null>(
    value === null ? null : dateKeyOf(value),
  );

  const loaded = useFreeDays(source, weekStart);
  // La settimana dopo si carica intanto che si guarda questa: arrivarci è immediato.
  useFreeDays(source, weekStart < lastWeek ? addDays(weekStart, 7) : null);

  const earliest = earliestStart(now, rules);
  const lastDay = lastBookableDay(now, rules);
  const days = loaded?.map((day) => ({
    dateKey: day.dateKey,
    starts: day.dateKey > lastDay ? [] : day.starts.filter((start) => start >= earliest),
  }));

  const showWeek = (next: DateKey) => {
    setWeekStart(next);
    setChosenDay(null);
    onChange(null);
  };

  const header = (
    <View style={styles.week}>
      <IconButton
        icon={ChevronLeftIcon}
        label="Settimana prima"
        disabled={weekStart <= firstWeek}
        onPress={() => showWeek(addDays(weekStart, -7))}
      />
      <AppText variant="subheading" style={styles.weekTitle}>
        {capitalize(formatWeekRange(weekStart))}
      </AppText>
      <IconButton
        icon={ChevronRightIcon}
        label="Settimana dopo"
        disabled={weekStart >= lastWeek}
        onPress={() => showWeek(addDays(weekStart, 7))}
        testID="week-next"
      />
    </View>
  );

  if (days === undefined) {
    return (
      <View style={styles.container}>
        {header}
        <Skeleton label="Cerco gli orari liberi" style={styles.container}>
          <Bone height={72} />
          <Bone width={140} height={14} />
          <Bone height={44} />
          <Bone height={44} />
        </Skeleton>
      </View>
    );
  }

  const firstFree = days.find((day) => day.starts.length > 0)?.dateKey;
  const selected = chosenDay ?? firstFree ?? days[0].dateKey;
  const starts = days.find((day) => day.dateKey === selected)?.starts ?? [];
  const morning = starts.filter((start) => toShopTime(start).minutes < AFTERNOON);
  const afternoon = starts.filter((start) => toShopTime(start).minutes >= AFTERNOON);

  const group = (title: string, times: number[]) =>
    times.length === 0 ? null : (
      <View style={styles.group}>
        <AppText variant="caption">{title}</AppText>
        <ChipGroup>
          {times.map((start) => (
            <Chip
              key={start}
              label={formatTime(start)}
              selected={start === value}
              style={styles.slot}
              onPress={() => onChange(start)}
              testID={`free-${formatTime(start)}`}
            />
          ))}
        </ChipGroup>
      </View>
    );

  return (
    <View style={styles.container}>
      {header}
      <WeekStrip
        weekStart={weekStart}
        selected={selected}
        today={today}
        counts={Object.fromEntries(days.map((day) => [day.dateKey, day.starts.length]))}
        describe={(count) =>
          count === 0 ? 'nessun orario libero' : count === 1 ? '1 orario libero' : `${count} orari liberi`
        }
        onSelect={(dateKey) => {
          setChosenDay(dateKey);
          onChange(null);
        }}
      />
      {firstFree === undefined ? (
        <View style={styles.group}>
          <AppText>In questa settimana non c’è posto.</AppText>
          {weekStart < lastWeek ? (
            <Button
              label="Guarda la settimana dopo"
              variant="secondary"
              onPress={() => showWeek(addDays(weekStart, 7))}
            />
          ) : null}
        </View>
      ) : (
        <Reveal key={selected} style={styles.container}>
          <AppText variant="bodyStrong">{formatDateLong(selected)}</AppText>
          {starts.length === 0 ? (
            <AppText variant="small" color={colors.muted}>
              Nessun orario libero in questo giorno. Quelli con il puntino hanno posto.
            </AppText>
          ) : null}
          {group('Mattina', morning)}
          {group('Pomeriggio', afternoon)}
        </Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  week: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekTitle: { textAlign: 'center', flex: 1 },
  group: { gap: spacing.sm },
  slot: { width: 72, paddingHorizontal: 0 },
});
