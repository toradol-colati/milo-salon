/**
 * I pezzi di movimento dell'app: risposta al tocco, sagome di caricamento,
 * contenuti che entrano in dissolvenza o di lato. Tempi e molle stanno in
 * `src/theme`. Con «riduci movimento» attivo sul telefono nulla si muove.
 */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type DimensionValue,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { colors, motion, radius } from '@/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressState = { pressed: boolean; hovered: boolean };

type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  /** Quanto si rimpicciolisce mentre è premuto: 1 per non muoversi affatto. */
  pressedScale?: number;
  /** Il testo che il browser mostra fermando il mouse sopra: per i pulsanti con la sola icona. */
  tooltip?: string;
  style?: StyleProp<ViewStyle> | ((state: PressState) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: PressState) => ReactNode);
};

/**
 * Un elemento che si tocca: si rimpicciolisce appena sotto il dito e torna
 * con una molla. `style` e `children` possono dipendere da premuto/sorvolato.
 */
export function PressableScale({
  pressedScale = 0.97,
  tooltip,
  style,
  children,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  ...rest
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const state = { pressed, hovered };

  const press = (down: boolean) => {
    setPressed(down);
    if (!reduced) scale.set(withSpring(down ? pressedScale : 1, motion.press));
  };

  return (
    <AnimatedPressable
      {...rest}
      {...(Platform.OS === 'web' && tooltip ? ({ title: tooltip } as object) : null)}
      onPressIn={(event: GestureResponderEvent) => {
        press(true);
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        press(false);
        onPressOut?.(event);
      }}
      onHoverIn={(event) => {
        setHovered(true);
        onHoverIn?.(event);
      }}
      onHoverOut={(event) => {
        setHovered(false);
        onHoverOut?.(event);
      }}
      style={[typeof style === 'function' ? style(state) : style, animated]}>
      {typeof children === 'function' ? children(state) : children}
    </AnimatedPressable>
  );
}

/** Dopo quanto compaiono le sagome: se i dati arrivano prima, non si vedono affatto. */
const SKELETON_DELAY_MS = 140;
const BAND_WIDTH = 140;

const ShimmerContext = createContext<SharedValue<number> | null>(null);

/**
 * Un gruppo di sagome (`Bone`) al posto di un contenuto che sta arrivando.
 * Un solo luccichio le attraversa tutte insieme.
 */
export function Skeleton({
  children,
  style,
  label = 'Caricamento in corso',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  label?: string;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (reduced) return;
    progress.set(
      withRepeat(withTiming(1, { duration: motion.shimmer, easing: Easing.inOut(Easing.quad) }), -1),
    );
    return () => cancelAnimation(progress);
  }, [progress, reduced]);

  if (!visible) return <View style={style} />;
  return (
    <ShimmerContext.Provider value={progress}>
      <Animated.View
        entering={FadeIn.duration(motion.fade)}
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        style={style}
        testID="skeleton">
        {children}
      </Animated.View>
    </ShimmerContext.Provider>
  );
}

/** Una sagoma: un rettangolo arrotondato grande quanto il contenuto che sostituisce. */
export function Bone({
  width = '100%',
  height = 14,
  round = radius.block,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  round?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const shared = useContext(ShimmerContext);
  const still = useSharedValue(0);
  const progress = shared ?? still;
  const [boneWidth, setBoneWidth] = useState(0);
  const band = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.get(), [0, 1], [-BAND_WIDTH, boneWidth + BAND_WIDTH]) },
    ],
  }));
  return (
    <View
      onLayout={(event) => setBoneWidth(event.nativeEvent.layout.width)}
      style={[styles.bone, { width, height, borderRadius: round }, style]}>
      {shared === null ? null : (
        <Animated.View style={[styles.band, band]}>
          <View style={styles.bandEdge} />
          <View style={styles.bandCore} />
          <View style={styles.bandEdge} />
        </Animated.View>
      )}
    </View>
  );
}

/** Il contenuto appena arrivato compare in dissolvenza al posto delle sagome. */
export function Reveal({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View entering={FadeIn.duration(motion.fade)} style={style}>
      {children}
    </Animated.View>
  );
}

export type SlideDirection = 'forward' | 'back' | 'none';

/**
 * Contenuto che entra di lato quando viene montato: da destra andando
 * avanti nel tempo, da sinistra tornando indietro. Chi lo usa gli cambia
 * `key` a ogni giorno o settimana nuovi.
 */
export function SlideIn({
  direction,
  children,
  style,
}: {
  direction: SlideDirection;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const entering =
    direction === 'none'
      ? FadeIn.duration(motion.fade)
      : (direction === 'forward' ? FadeInRight : FadeInLeft).duration(motion.slide);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bone: { backgroundColor: colors.sunken, overflow: 'hidden' },
  band: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: BAND_WIDTH,
    flexDirection: 'row',
  },
  bandEdge: { flex: 1, backgroundColor: colors.surface, opacity: 0.35 },
  bandCore: { flex: 1, backgroundColor: colors.surface, opacity: 0.7 },
});
