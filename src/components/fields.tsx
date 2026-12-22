import { useEffect, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { colors, fonts, motion, radius, shadow, spacing, TOUCH_TARGET } from '@/theme';

import type { IconComponent } from './icons';
import { Bone, PressableScale, Skeleton } from './motion';
import { AppText } from './text';

/** L'elemento a cui punta un `ref` su un campo di testo (per esempio per dargli il fuoco). */
export type TextFieldRef = ComponentRef<typeof TextInput>;

type TextFieldProps = Omit<TextInputProps, 'style' | 'ref'> & {
  label?: string;
  /** Testo d'aiuto sotto il campo. */
  hint?: string;
  error?: string | null;
  icon?: IconComponent;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<TextFieldRef>;
};

export function TextField({
  ref,
  label,
  hint,
  error,
  icon: Icon,
  right,
  style,
  multiline,
  onFocus,
  onBlur,
  ...inputProps
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, style]}>
      {label ? <AppText variant="smallStrong">{label}</AppText> : null}
      <View
        style={[
          styles.inputBox,
          multiline ? styles.inputBoxMultiline : null,
          focused ? styles.inputBoxFocused : null,
          error ? styles.inputBoxError : null,
        ]}>
        {Icon ? <Icon color={colors.faint} size={20} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label ?? inputProps.placeholder}
          placeholderTextColor={colors.faint}
          selectionColor={colors.accent}
          multiline={multiline}
          {...inputProps}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, multiline ? styles.inputMultiline : null]}
        />
        {right}
      </View>
      {error ? (
        <AppText variant="small" color={colors.danger}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="small">{hint}</AppText>
      ) : null}
    </View>
  );
}

type ChipProps = {
  label: string;
  /** Seconda riga più piccola, per esempio la durata di un servizio. */
  detail?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Chip({
  label,
  detail,
  selected = false,
  disabled = false,
  onPress,
  style,
  testID,
}: ChipProps) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={() => {
        if (!selected) haptics.select();
        onPress();
      }}
      pressedScale={0.95}
      testID={testID}
      style={({ pressed, hovered }) => [
        styles.chip,
        hovered && !selected ? styles.chipHovered : null,
        pressed && !selected ? styles.chipPressed : null,
        selected ? styles.chipSelected : null,
        disabled ? styles.chipDisabled : null,
        style,
      ]}>
      <AppText style={[styles.chipLabel, selected ? styles.chipLabelSelected : null]}>{label}</AppText>
      {detail ? (
        <AppText variant="caption" color={selected ? colors.onInkMuted : colors.muted}>
          {detail}
        </AppText>
      ) : null}
    </PressableScale>
  );
}

export function ChipGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.chipGroup, style]}>{children}</View>;
}

type SegmentedProps<Value extends string> = {
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
};

/** Selettore a due o tre voci: l'evidenziazione scivola sulla voce scelta. */
export function Segmented<Value extends string>({ options, value, onChange }: SegmentedProps<Value>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [width, setWidth] = useState(0);
  const segmentWidth = width / options.length;
  const position = useSharedValue(index);
  useEffect(() => {
    position.set(withSpring(index, motion.glide));
  }, [index, position]);
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * segmentWidth }],
  }));

  return (
    <View accessibilityRole="tablist" style={styles.segmented}>
      <View
        style={styles.segmentedTrack}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Animated.View style={[styles.segmentThumb, { width: segmentWidth }, thumb]} />
        ) : null}
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => {
                if (selected) return;
                haptics.select();
                onChange(option.value);
              }}
              testID={`segment-${option.value}`}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.segment,
                (pressed || hovered) && !selected ? styles.segmentPressed : null,
              ]}>
              <AppText style={[styles.segmentLabel, selected ? styles.segmentLabelSelected : null]}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Un modulo mentre arrivano i suoi dati: etichette e campi come sagome. */
export function FormSkeleton({ fields = 3, label }: { fields?: number; label?: string }) {
  return (
    <Skeleton label={label} style={styles.formSkeleton}>
      {Array.from({ length: fields }, (_, index) => (
        <View key={index} style={styles.field}>
          <Bone width={96 + (index % 2) * 34} height={12} />
          <Bone height={52} round={radius.control} />
        </View>
      ))}
    </Skeleton>
  );
}

export function SwitchRow({
  label,
  detail,
  value,
  onChange,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <AppText variant="bodyStrong">{label}</AppText>
        {detail ? <AppText variant="small">{detail}</AppText> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.green }}
        thumbColor={colors.white}
        {...(Platform.OS === 'web' ? { activeThumbColor: colors.white } : null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs + 2 },
  formSkeleton: { gap: spacing.lg },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  inputBoxMultiline: { alignItems: 'flex-start', paddingVertical: spacing.md },
  inputBoxFocused: { borderColor: colors.inkStrong },
  inputBoxError: { borderColor: colors.danger },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.inkStrong,
    paddingVertical: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  inputMultiline: { minHeight: 72, textAlignVertical: 'top', lineHeight: 22 },
  chip: {
    minHeight: TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.inkStrong, borderColor: colors.inkStrong },
  chipHovered: { borderColor: colors.faint },
  chipPressed: { backgroundColor: colors.sunken },
  chipDisabled: { opacity: 0.4 },
  chipLabel: { fontFamily: fonts.bodySemiBold, fontSize: 15, lineHeight: 20, color: colors.inkStrong },
  chipLabelSelected: { color: colors.white },
  chipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segmented: { backgroundColor: colors.sunken, borderRadius: radius.pill, padding: 4 },
  segmentedTrack: { flexDirection: 'row' },
  segmentThumb: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...shadow,
  },
  segment: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
  },
  segmentPressed: { opacity: 0.6 },
  segmentLabel: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.muted },
  segmentLabelSelected: { fontFamily: fonts.bodySemiBold, color: colors.inkStrong },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: TOUCH_TARGET },
  switchText: { flex: 1, gap: 2 },
});
