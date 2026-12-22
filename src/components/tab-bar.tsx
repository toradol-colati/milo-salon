import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { colors, fonts, MAX_CONTENT_WIDTH, motion, radius, spacing } from '@/theme';

import type { IconComponent } from './icons';
import { PressableScale } from './motion';
import { AppText } from './text';

/** Icona di ogni scheda, per nome del file che la contiene. */
export type TabIcons = Record<string, IconComponent>;

const BAR_HEIGHT = 64;
const PILL_HEIGHT = 46;
const ICON_SIZE = 23;
const LABEL_GAP = spacing.sm;
/** Spazio tra la pillola e i bordi della sua casella. */
const PILL_INSET = 4;

/** Quanto è «scelta» la scheda `index` quando l'evidenziazione si trova in `position`: da 0 a 1. */
function activeness(position: number, index: number): number {
  'worklet';
  return Math.max(0, 1 - Math.abs(position - index));
}

/**
 * Barra di navigazione in basso. La scheda aperta si allarga in una pillola
 * scura con icona e nome; cambiando scheda la pillola scivola su quella nuova.
 * È disegnata dall'app (non dal sistema) così è uguale su iPhone, Android e browser.
 */
export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  icons,
}: BottomTabBarProps & { icons: TabIcons }) {
  const count = state.routes.length;
  const [barWidth, setBarWidth] = useState(0);
  const [labelWidths, setLabelWidths] = useState<number[]>(() => state.routes.map(() => 0));
  const measured = barWidth > 0 && labelWidths.every((width) => width > 0);

  const position = useSharedValue(state.index);
  useEffect(() => {
    position.set(withSpring(state.index, motion.glide));
  }, [position, state.index]);

  // La larghezza di ogni casella: quella scelta fa posto anche al nome.
  const widths = useDerivedValue(() => {
    const current = position.get();
    let extra = 0;
    for (let index = 0; index < count; index++) {
      extra += activeness(current, index) * (labelWidths[index] + LABEL_GAP);
    }
    const base = (barWidth - extra) / count;
    return labelWidths.map(
      (labelWidth, index) => base + activeness(current, index) * (labelWidth + LABEL_GAP),
    );
  });

  const pill = useAnimatedStyle(() => {
    const current = Math.min(Math.max(position.get(), 0), count - 1);
    const from = Math.min(Math.floor(current), count - 1);
    const to = Math.min(from + 1, count - 1);
    const progress = current - from;
    const cells = widths.get();
    let left = 0;
    for (let index = 0; index < from; index++) left += cells[index];
    return {
      transform: [{ translateX: left + progress * cells[from] + PILL_INSET }],
      width: (1 - progress) * cells[from] + progress * cells[to] - PILL_INSET * 2,
    };
  });

  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      <View
        accessibilityRole="tablist"
        style={styles.inner}
        onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}>
        {measured ? <Animated.View pointerEvents="none" style={[styles.pill, pill]} /> : null}
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const label = descriptors[route.key].options.title ?? route.name;
          return (
            <Tab
              key={route.key}
              index={index}
              label={label}
              icon={icons[route.name]}
              focused={focused}
              measured={measured}
              position={position}
              widths={widths}
              labelWidth={labelWidths[index]}
              onLabelWidth={(width) =>
                setLabelWidths((current) =>
                  current[index] === width
                    ? current
                    : current.map((value, at) => (at === index ? width : value)),
                )
              }
              onPress={() => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  haptics.select();
                  navigateToTab(route.key);
                }
              }}
              testID={`tab-${route.name}`}
            />
          );
        })}
      </View>
    </View>
  );
}

type TabProps = {
  index: number;
  label: string;
  icon: IconComponent | undefined;
  focused: boolean;
  /** Falso al primo disegno, prima di conoscere le misure: le caselle sono tutte uguali. */
  measured: boolean;
  position: SharedValue<number>;
  widths: SharedValue<number[]>;
  labelWidth: number;
  onLabelWidth: (width: number) => void;
  onPress: () => void;
  testID: string;
};

function Tab({
  index,
  label,
  icon: Icon,
  focused,
  measured,
  position,
  widths,
  labelWidth,
  onLabelWidth,
  onPress,
  testID,
}: TabProps) {
  const cell = useAnimatedStyle(() => ({ width: widths.get()[index] }));
  const text = useAnimatedStyle(() => {
    const active = activeness(position.get(), index);
    return {
      width: active * (labelWidth + LABEL_GAP),
      // Il nome compare solo quando la pillola è quasi arrivata.
      opacity: Math.max(0, active * 2 - 1),
    };
  });
  const iconOn = useAnimatedStyle(() => ({ opacity: activeness(position.get(), index) }));
  const iconOff = useAnimatedStyle(() => ({ opacity: 1 - activeness(position.get(), index) }));

  return (
    <Animated.View style={[styles.cell, measured ? cell : styles.cellEqual]}>
      <PressableScale
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        tooltip={label}
        onPress={onPress}
        pressedScale={0.92}
        testID={testID}
        style={styles.tab}>
        <View style={styles.icon}>
          {Icon ? (
            <>
              <Animated.View style={[styles.iconLayer, iconOff]}>
                <Icon color={colors.muted} size={ICON_SIZE} strokeWidth={1.9} />
              </Animated.View>
              <Animated.View style={[styles.iconLayer, iconOn]}>
                <Icon color={colors.background} size={ICON_SIZE} strokeWidth={2.1} />
              </Animated.View>
            </>
          ) : null}
        </View>
        <Animated.View style={[styles.labelBox, text]}>
          <AppText numberOfLines={1} ellipsizeMode="clip" style={[styles.label, { width: labelWidth }]}>
            {label}
          </AppText>
        </Animated.View>
      </PressableScale>
      {/* Una copia invisibile, libera di allargarsi, serve solo a misurare il nome. */}
      <View pointerEvents="none" style={styles.measure}>
        <AppText
          // Due punti in più: la misura può essere arrotondata per difetto.
          onLayout={(event) => onLabelWidth(Math.ceil(event.nativeEvent.layout.width) + 2)}
          style={styles.measureLabel}>
          {label}
        </AppText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  inner: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    height: BAR_HEIGHT,
    alignItems: 'center',
  },
  pill: {
    position: 'absolute',
    left: 0,
    top: (BAR_HEIGHT - PILL_HEIGHT) / 2,
    height: PILL_HEIGHT,
    borderRadius: radius.pill,
    backgroundColor: colors.inkStrong,
  },
  cell: { height: BAR_HEIGHT },
  cellEqual: { flex: 1 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  icon: { width: ICON_SIZE, height: ICON_SIZE },
  iconLayer: { position: 'absolute', top: 0, left: 0 },
  labelBox: { height: PILL_HEIGHT, overflow: 'hidden' },
  label: {
    position: 'absolute',
    right: 0,
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: PILL_HEIGHT,
    color: colors.background,
    textAlign: 'right',
  },
  measure: { position: 'absolute', left: 0, top: 0, width: 400, opacity: 0 },
  measureLabel: { alignSelf: 'flex-start', fontFamily: fonts.bodySemiBold, fontSize: 14 },
});
