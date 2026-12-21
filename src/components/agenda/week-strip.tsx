import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/text';
import { colors, fonts, radius, spacing } from '@/theme';
import { formatDateLong } from '@shared/format';
import { addDays, type DateKey } from '@shared/time';

const WEEKDAY_INITIALS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

type Props = {
  weekStart: DateKey;
  selected: DateKey;
  today: DateKey;
  /** Quanti appuntamenti ha ogni giorno: sotto il numero compare un puntino. */
  counts: Record<DateKey, number>;
  onSelect: (dateKey: DateKey) => void;
};

/** I sette giorni della settimana, per passare da un giorno all'altro con un tocco. */
export function WeekStrip({ weekStart, selected, today, counts, onSelect }: Props) {
  return (
    <View style={styles.strip}>
      {WEEKDAY_INITIALS.map((initial, index) => {
        const dateKey = addDays(weekStart, index);
        const isSelected = dateKey === selected;
        const isToday = dateKey === today;
        const count = counts[dateKey] ?? 0;
        return (
          <Pressable
            key={dateKey}
            accessibilityRole="button"
            accessibilityLabel={`${formatDateLong(dateKey)}, ${count === 1 ? '1 appuntamento' : `${count} appuntamenti`}`}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onSelect(dateKey)}
            testID={`day-${dateKey}`}
            style={styles.day}>
            <AppText variant="caption" color={isToday ? colors.accentText : colors.faint}>
              {initial}
            </AppText>
            <View style={[styles.circle, isSelected ? styles.circleSelected : null]}>
              <AppText
                style={[
                  styles.number,
                  isToday ? styles.numberToday : null,
                  isSelected ? styles.numberSelected : null,
                ]}>
                {Number(dateKey.slice(8))}
              </AppText>
            </View>
            <View style={[styles.dot, count > 0 ? styles.dotVisible : null]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: spacing.xs },
  circle: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleSelected: { backgroundColor: colors.inkStrong },
  number: { fontFamily: fonts.headingMedium, fontSize: 17, color: colors.inkStrong },
  numberToday: { color: colors.accentText, fontFamily: fonts.heading },
  numberSelected: { color: colors.white },
  dot: { width: 5, height: 5, borderRadius: radius.pill, backgroundColor: 'transparent' },
  dotVisible: { backgroundColor: colors.accent },
});
