import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, radius, spacing, TOUCH_TARGET } from '@/theme';

import type { IconComponent } from './icons';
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

const palette: Record<Variant, { background: string; pressed: string; label: string; border?: string }> = {
  primary: { background: colors.accent, pressed: '#f05e10', label: colors.inkStrong },
  dark: { background: colors.inkStrong, pressed: '#333333', label: colors.white },
  secondary: {
    background: colors.surface,
    pressed: colors.sunken,
    label: colors.inkStrong,
    border: colors.border,
  },
  danger: {
    background: colors.surface,
    pressed: colors.dangerTint,
    label: colors.danger,
    border: colors.dangerTint,
  },
  ghost: { background: 'transparent', pressed: colors.sunken, label: colors.inkStrong },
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        size === 'compact' ? styles.compact : styles.regular,
        { backgroundColor: pressed ? tones.pressed : tones.background },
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
    </Pressable>
  );
}

type IconButtonProps = {
  icon: IconComponent;
  /** Letto dagli screen reader: l'icona da sola non dice cosa fa il pulsante. */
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        background ? { backgroundColor: background } : null,
        pressed ? styles.iconButtonPressed : null,
        disabled ? styles.disabled : null,
        style,
      ]}>
      <Icon color={color} size={22} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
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
  iconButtonPressed: { backgroundColor: colors.sunken },
});
