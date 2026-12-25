import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import { PressableScale } from '@/components/motion';
import { AppText } from '@/components/text';
import { countAppointments } from '@/lib/appointments';
import { haptics } from '@/lib/haptics';
import { colors, fonts, motion, radius, spacing } from '@/theme';
import { formatDateLong } from '@shared/format';
import { addDays, type DateKey } from '@shared/time';

const WEEKDAY_INITIALS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
const CIRCLE = 38;

type Props = {
  weekStart: DateKey;
  selected: DateKey;
  today: DateKey;
  /** Quanti appuntamenti (o orari liberi) ha ogni giorno: sotto il numero compare un puntino. */
  counts: Record<DateKey, number>;
  /** Come leggere il conteggio a chi usa un lettore di schermo. */
  describe?: (count: number) => string;
  onSelect: (dateKey: DateKey) => void;
};

/**
 * I sette giorni della settimana, per passare da un giorno all'altro con un
 * tocco. Il cerchio scuro scivola sul giorno scelto.
 */
export function WeekStrip({ weekStart, selected, today, counts, describe = countAppointments, onSelect }: Props) {
  const days = WEEKDAY_INITIALS.map((_, index) => addDays(weekStart, index));
  const selectedIndex = days.indexOf(selected);
  const [width, setWidth] = useState(0);
  const cell = width / 7;

  // Dove si trova il cerchio, in numero di giorni dal lunedì.
  const position = useSharedValue(Math.max(selectedIndex, 0));
  useEffect(() => {
    if (selectedIndex >= 0) position.set(withSpring(selectedIndex, motion.glide));
  }, [position, selectedIndex]);

  const circle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * cell + (cell - CIRCLE) / 2 }],
  }));

  return (
    <View style={styles.strip} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && selectedIndex >= 0 ? (
        <Animated.View pointerEvents="none" style={[styles.circle, circle]} />
      ) : null}
      {days.map((dateKey, index) => {
        const isSelected = dateKey === selected;
        const isToday = dateKey === today;
        const count = counts[dateKey] ?? 0;
        return (
          <PressableScale
            key={dateKey}
            accessibilityRole="button"
            accessibilityLabel={`${formatDateLong(dateKey)}, ${describe(count)}`}
            accessibilityState={{ selected: isSelected }}
            onPress={() => {
              if (!isSelected) haptics.select();
              onSelect(dateKey);
            }}
            pressedScale={0.9}
            testID={`day-${dateKey}`}
            style={styles.day}>
            <AppText variant="caption" color={isToday ? colors.accentText : colors.faint}>
              {WEEKDAY_INITIALS[index]}
            </AppText>
            <View style={styles.numberBox}>
              <DayNumber index={index} position={position} isToday={isToday}>
                {Number(dateKey.slice(8))}
              </DayNumber>
            </View>
            <View style={[styles.dot, count > 0 ? styles.dotVisible : null]} />
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Il numero del giorno: diventa chiaro mentre il cerchio scuro gli passa sopra. */
function DayNumber({
  index,
  position,
  isToday,
  children,
}: {
  index: number;
  position: SharedValue<number>;
  isToday: boolean;
  children: number;
}) {
  const base = isToday ? colors.accentText : colors.inkStrong;
  const color = useAnimatedStyle(() => ({
    color: interpolateColor(
      Math.max(0, 1 - Math.abs(position.get() - index)),
      [0, 0.6, 1],
      [base, base, colors.white],
    ),
  }));
  return (
    <Animated.Text style={[styles.number, isToday ? styles.numberToday : null, color]}>
      {children}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: spacing.xs },
  circle: {
    position: 'absolute',
    left: 0,
    // Sotto l'iniziale del giorno: margine, riga di testo, spazio.
    top: spacing.xs + 16 + 3,
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: radius.pill,
    backgroundColor: colors.inkStrong,
  },
  numberBox: { width: CIRCLE, height: CIRCLE, alignItems: 'center', justifyContent: 'center' },
  number: {
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
    color: colors.inkStrong,
    fontVariant: ['tabular-nums'],
  },
  numberToday: { fontFamily: fonts.bodySemiBold },
  dot: { width: 5, height: 5, borderRadius: radius.pill, backgroundColor: 'transparent' },
  dotVisible: { backgroundColor: colors.accent },
});
