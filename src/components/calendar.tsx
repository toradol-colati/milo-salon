import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme';
import { formatDateLong, formatMonthYear } from '@shared/format';
import {
  addDays,
  addMonths,
  daysInMonth,
  firstOfMonth,
  weekdayOf,
  type DateKey,
} from '@shared/time';

import { IconButton } from './button';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';
import { AppText } from './text';

const WEEKDAY_INITIALS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

export type DateRange = { from: DateKey; to: DateKey };

type Props = {
  today: DateKey;
  /** Giorni che non si possono scegliere (per esempio quelli già passati). */
  minDate?: DateKey;
} & (
  | { mode?: 'single'; value: DateKey; onChange: (dateKey: DateKey) => void }
  | { mode: 'range'; value: DateRange; onChange: (range: DateRange) => void }
);

/**
 * Calendario mensile, uguale su iPhone, Android e browser. Con `mode="range"`
 * il primo tocco sceglie l'inizio del periodo, il secondo la fine.
 */
export function MonthCalendar(props: Props) {
  const { today, minDate } = props;
  const anchor = props.mode === 'range' ? props.value.from : props.value;
  const [month, setMonth] = useState(() => firstOfMonth(anchor));
  // In modalità periodo: vero dopo il primo tocco, in attesa del giorno finale.
  const [pickingEnd, setPickingEnd] = useState(false);

  const leadingBlanks = weekdayOf(month);
  const days = Array.from({ length: daysInMonth(month) }, (_, index) => addDays(month, index));
  const cells: (DateKey | null)[] = [...Array<null>(leadingBlanks).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);

  function select(dateKey: DateKey) {
    if (props.mode !== 'range') {
      props.onChange(dateKey);
      return;
    }
    if (!pickingEnd) {
      props.onChange({ from: dateKey, to: dateKey });
      setPickingEnd(true);
      return;
    }
    const { from } = props.value;
    props.onChange(dateKey < from ? { from: dateKey, to: from } : { from, to: dateKey });
    setPickingEnd(false);
  }

  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <IconButton
          icon={ChevronLeftIcon}
          label="Mese precedente"
          onPress={() => setMonth(addMonths(month, -1))}
        />
        <AppText variant="subheading" style={styles.monthLabel}>
          {formatMonthYear(month)}
        </AppText>
        <IconButton
          icon={ChevronRightIcon}
          label="Mese successivo"
          onPress={() => setMonth(addMonths(month, 1))}
        />
      </View>
      <View style={styles.week}>
        {WEEKDAY_INITIALS.map((initial, index) => (
          <AppText key={index} variant="caption" style={styles.weekdayLabel}>
            {initial}
          </AppText>
        ))}
      </View>
      {chunk(cells, 7).map((week, weekIndex) => (
        <View key={weekIndex} style={styles.week}>
          {week.map((dateKey, dayIndex) => {
            if (dateKey === null) {
              return <View key={dayIndex} style={styles.cell} />;
            }
            const disabled = minDate !== undefined && dateKey < minDate;
            const isEdge =
              props.mode === 'range'
                ? dateKey === props.value.from || dateKey === props.value.to
                : dateKey === props.value;
            const isInside =
              props.mode === 'range' && dateKey > props.value.from && dateKey < props.value.to;
            return (
              <View key={dayIndex} style={[styles.cell, isInside ? styles.cellInside : null]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={formatDateLong(dateKey)}
                  accessibilityState={{ selected: isEdge || isInside, disabled }}
                  disabled={disabled}
                  onPress={() => select(dateKey)}
                  style={({ pressed }) => [
                    styles.day,
                    isEdge ? styles.daySelected : null,
                    pressed && !isEdge ? styles.dayPressed : null,
                    dateKey === today && !isEdge ? styles.dayToday : null,
                  ]}>
                  <AppText
                    style={[
                      styles.dayLabel,
                      isEdge ? styles.dayLabelSelected : null,
                      dateKey === today && !isEdge ? styles.dayLabelToday : null,
                      disabled ? styles.dayLabelDisabled : null,
                    ]}>
                    {Number(dateKey.slice(8))}
                  </AppText>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function chunk<Item>(items: Item[], size: number): Item[][] {
  const rows: Item[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}

const styles = StyleSheet.create({
  calendar: { gap: 2 },
  monthRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.xs },
  monthLabel: { flex: 1, textAlign: 'center' },
  week: { flexDirection: 'row' },
  weekdayLabel: { flex: 1, textAlign: 'center', paddingVertical: spacing.xs, color: colors.faint },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  cellInside: { backgroundColor: colors.sunken },
  day: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { backgroundColor: colors.inkStrong },
  dayPressed: { backgroundColor: colors.sunken },
  dayToday: { borderWidth: 1.5, borderColor: colors.accent },
  dayLabel: { fontFamily: fonts.headingMedium, fontSize: 16, color: colors.inkStrong },
  dayLabelSelected: { color: colors.white },
  dayLabelToday: { color: colors.accentText },
  dayLabelDisabled: { color: colors.faint, opacity: 0.6 },
});
