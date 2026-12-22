import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { colors, fonts, motion, radius, spacing, TOUCH_TARGET } from '@/theme';

import type { IconComponent } from './icons';
import { PressableScale } from './motion';
import { AppText } from './text';

type Variant = 'primary' | 'dark' | 'secondary' | 'danger' | 'ghost';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconComponent;
  loading?: boolean;
  disabled?: boolean;
  /** `compact` per i pulsanti dentro una riga o una scheda. */
  size?: 'regular' | 'compact';
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

type Tones = { background: string; hovered: string; pressed: string; label: string; border?: string };

const palette: Record<Variant, Tones> = {
  primary: {
    background: colors.accent,
    hovered: colors.accentPressed,
    pressed: colors.accentPressed,
    label: colors.inkStrong,
  },
  dark: {
    background: colors.inkStrong,
    hovered: colors.inkPressed,
    pressed: colors.inkPressed,
    label: colors.white,
  },
  secondary: {
    background: colors.surface,
    hovered: colors.background,
    pressed: colors.sunken,
    label: colors.inkStrong,
    border: colors.border,
  },
  danger: {
    background: colors.surface,
    hovered: colors.dangerTint,
    pressed: colors.dangerTint,
    label: colors.danger,
    border: colors.dangerTint,
  },
  ghost: {
    background: 'transparent',
    hovered: colors.sunken,
    pressed: colors.sunken,
    label: colors.inkStrong,
  },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon: Icon,
  loading = false,
  disabled = false,
  size = 'regular',
  style,
  testID,
}: Props) {
  const tones = palette[variant];
  const inactive = disabled || loading;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={() => {
        // Solo i pulsanti che avviano qualcosa di importante si fanno sentire.
        if (variant === 'primary' || variant === 'dark') haptics.tap();
        onPress();
      }}
      testID={testID}
      style={({ pressed, hovered }) => [
        styles.base,
        size === 'compact' ? styles.compact : styles.regular,
        {
          backgroundColor: pressed ? tones.pressed : hovered ? tones.hovered : tones.background,
        },
        tones.border ? { borderWidth: 1, borderColor: tones.border } : null,
        disabled ? styles.disabled : null,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={tones.label} size="small" />
      ) : Icon ? (
        <Icon color={tones.label} size={size === 'compact' ? 16 : 18} strokeWidth={2.25} />
      ) : null}
      <AppText
        numberOfLines={1}
        style={[styles.label, size === 'compact' ? styles.labelCompact : null, { color: tones.label }]}>
        {label}
      </AppText>
    </PressableScale>
  );
}

type IconButtonProps = {
  icon: IconComponent;
  /** Letto dagli screen reader e mostrato dal browser fermando il mouse: l'icona da sola non dice cosa fa. */
  label: string;
  onPress: () => void;
  color?: string;
  background?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function IconButton({
  icon: Icon,
  label,
  onPress,
  color = colors.inkStrong,
  background,
  disabled = false,
  style,
  testID,
}: IconButtonProps) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      tooltip={label}
      disabled={disabled}
      onPress={onPress}
      pressedScale={0.9}
      testID={testID}
      hitSlop={4}
      style={({ pressed, hovered }) => [
        styles.iconButton,
        background ? { backgroundColor: background } : null,
        hovered && !background ? styles.iconButtonHovered : null,
        pressed && !background ? styles.iconButtonPressed : null,
        (pressed || hovered) && background ? styles.iconButtonDimmed : null,
        disabled ? styles.disabled : null,
        style,
      ]}>
      <Icon color={color} size={22} strokeWidth={2} />
    </PressableScale>
  );
}

type HoldButtonProps = {
  /** Cosa fa: «Elimina cliente», «Disdici». */
  label: string;
  onConfirm: () => void;
  icon?: IconComponent;
  loading?: boolean;
  disabled?: boolean;
  /** `danger` cancella o disdice; `dark` per un'azione pesante ma non distruttiva. */
  variant?: 'danger' | 'dark';
  testID?: string;
};

/** Per quanto resta valida la prima toccata, in attesa della seconda. */
const ARMED_MS = 4000;

/**
 * Pulsante per le azioni che non si annullano con un tocco. Si conferma
 * tenendolo premuto finché la barra si riempie; lasciando prima, si svuota.
 * Chi non può tenere premuto (lettore di schermo, tastiera) lo tocca due
 * volte: la prima lo prepara, la seconda conferma.
 */
export function HoldButton({
  label,
  onConfirm,
  icon: Icon,
  loading = false,
  disabled = false,
  variant = 'danger',
  testID,
}: HoldButtonProps) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(0);
  const [armed, setArmed] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmedByHold = useRef(false);
  const inactive = disabled || loading;
  const dark = variant === 'dark';
  const tone = dark ? colors.white : colors.danger;

  const clearTimers = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (armedTimer.current) clearTimeout(armedTimer.current);
    holdTimer.current = null;
    armedTimer.current = null;
  };
  useEffect(() => clearTimers, []);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));

  const confirm = () => {
    clearTimers();
    setArmed(false);
    haptics.hold();
    onConfirm();
  };

  const startHold = () => {
    confirmedByHold.current = false;
    // Con «riduci movimento» la barra non scorre: si conferma lo stesso tenendo premuto.
    if (!reduced) fill.set(withTiming(1, { duration: motion.hold, easing: Easing.linear }));
    holdTimer.current = setTimeout(() => {
      confirmedByHold.current = true;
      confirm();
    }, motion.hold);
  };

  const endHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    cancelAnimation(fill);
    fill.set(withTiming(0, { duration: motion.fade }));
  };

  const tap = () => {
    // La pressione lunga ha già confermato: il rilascio non conta come tocco.
    if (confirmedByHold.current) {
      confirmedByHold.current = false;
      return;
    }
    if (armed) {
      confirm();
      return;
    }
    setArmed(true);
    haptics.warning();
    armedTimer.current = setTimeout(() => setArmed(false), ARMED_MS);
  };

  return (
    <View style={styles.hold}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={armed ? `${label}: tocca ancora per confermare` : label}
        accessibilityHint="Tieni premuto, oppure tocca due volte, per confermare"
        accessibilityState={{ disabled: inactive, busy: loading }}
        disabled={inactive}
        onPressIn={startHold}
        onPressOut={endHold}
        onPress={tap}
        pressedScale={0.98}
        testID={testID}
        style={[
          styles.base,
          styles.regular,
          styles.holdButton,
          dark ? styles.holdDark : styles.holdDanger,
          armed ? (dark ? styles.holdDarkArmed : styles.holdDangerArmed) : null,
          disabled ? styles.disabled : null,
        ]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.holdFill, dark ? styles.holdFillDark : styles.holdFillDanger, fillStyle]}
        />
        {loading ? (
          <ActivityIndicator color={tone} size="small" />
        ) : Icon ? (
          <Icon color={tone} size={18} strokeWidth={2.25} />
        ) : null}
        <AppText numberOfLines={1} style={[styles.label, { color: tone }]}>
          {armed ? 'Tocca ancora per confermare' : label}
        </AppText>
      </PressableScale>
      <AppText variant="caption" style={styles.holdHint}>
        Tieni premuto per confermare
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
  },
  regular: { minHeight: 52, paddingHorizontal: spacing.xl },
  compact: { minHeight: TOUCH_TARGET, paddingHorizontal: spacing.lg },
  label: { fontFamily: fonts.bodySemiBold, fontSize: 16, lineHeight: 22 },
  labelCompact: { fontSize: 15, lineHeight: 20 },
  disabled: { opacity: 0.45 },
  iconButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonHovered: { backgroundColor: colors.sunken },
  iconButtonPressed: { backgroundColor: colors.sunken },
  iconButtonDimmed: { opacity: 0.85 },
  hold: { gap: spacing.xs + 2 },
  holdButton: { overflow: 'hidden', borderWidth: 1 },
  holdDanger: { backgroundColor: colors.surface, borderColor: colors.dangerTint },
  holdDangerArmed: { borderColor: colors.danger, backgroundColor: colors.dangerTint },
  holdDark: { backgroundColor: colors.inkStrong, borderColor: colors.inkStrong },
  holdDarkArmed: { borderColor: colors.accent },
  holdFill: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  holdFillDanger: { backgroundColor: colors.dangerTint },
  holdFillDark: { backgroundColor: colors.accentDark },
  holdHint: { textAlign: 'center' },
});
