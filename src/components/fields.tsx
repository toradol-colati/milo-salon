import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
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

import { colors, fonts, radius, spacing, TOUCH_TARGET } from '@/theme';

import type { IconComponent } from './icons';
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
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        selected ? styles.chipSelected : null,
        pressed && !selected ? styles.chipPressed : null,
        disabled ? styles.chipDisabled : null,
        style,
      ]}>
      <AppText style={[styles.chipLabel, selected ? styles.chipLabelSelected : null]}>{label}</AppText>
      {detail ? (
        <AppText variant="caption" color={selected ? '#d9d4c7' : colors.muted}>
          {detail}
        </AppText>
      ) : null}
    </Pressable>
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

export function Segmented<Value extends string>({ options, value, onChange }: SegmentedProps<Value>) {
  return (
    <View accessibilityRole="tablist" style={styles.segmented}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected ? styles.segmentSelected : null]}>
            <AppText style={[styles.segmentLabel, selected ? styles.segmentLabelSelected : null]}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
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
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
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
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.inkStrong, borderColor: colors.inkStrong },
  chipPressed: { backgroundColor: colors.sunken },
  chipDisabled: { opacity: 0.4 },
  chipLabel: { fontFamily: fonts.bodySemiBold, fontSize: 15, lineHeight: 20, color: colors.inkStrong },
  chipLabelSelected: { color: colors.white },
  chipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.sunken,
    borderRadius: radius.md,
    padding: 3,
  },
  segment: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md - 3,
    paddingHorizontal: spacing.md,
  },
  segmentSelected: { backgroundColor: colors.surface },
  segmentLabel: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.muted },
  segmentLabelSelected: { fontFamily: fonts.bodySemiBold, color: colors.inkStrong },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: TOUCH_TARGET },
  switchText: { flex: 1, gap: 2 },
});
