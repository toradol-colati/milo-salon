import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing, TOUCH_TARGET } from '@/theme';
import { formatMinutes } from '@shared/format';

import { Chip, ChipGroup } from './fields';
import { ChevronDownIcon, ChevronUpIcon } from './icons';
import { AppText } from './text';

type Props = {
  label: string;
  /** Minuti dalla mezzanotte. */
  value: number;
  onChange: (minutes: number) => void;
  /** Ogni quanti minuti si può scegliere: 15 → :00 :15 :30 :45. */
  minuteStep?: number;
  /** Permette di scegliere le 24:00, per una fascia che arriva a fine giornata. */
  allowEndOfDay?: boolean;
  defaultOpen?: boolean;
};

/**
 * Scelta di un orario in due tocchi: l'ora, poi i minuti. Niente rotelle di
 * sistema, così si comporta allo stesso modo su ogni dispositivo.
 */
export function TimeField({
  label,
  value,
  onChange,
  minuteStep = 15,
  allowEndOfDay = false,
  defaultOpen = false,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  const hours = Array.from({ length: allowEndOfDay ? 25 : 24 }, (_, index) => index);
  const minutes = Array.from({ length: Math.ceil(60 / minuteStep) }, (_, index) => index * minuteStep);
  const Chevron = open ? ChevronUpIcon : ChevronDownIcon;

  return (
    <View style={styles.field}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${formatMinutes(value)}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.summary, pressed ? styles.summaryPressed : null]}>
        <AppText variant="bodyStrong" style={styles.label}>
          {label}
        </AppText>
        <AppText variant="number">{formatMinutes(value)}</AppText>
        <Chevron color={colors.faint} size={20} />
      </Pressable>
      {open ? (
        <View style={styles.picker}>
          <AppText variant="caption">Ora</AppText>
          <ChipGroup>
            {hours.map((option) => (
              <Chip
                key={option}
                label={String(option)}
                selected={option === hour}
                style={styles.option}
                onPress={() => onChange(option === 24 ? 24 * 60 : option * 60 + minute)}
              />
            ))}
          </ChipGroup>
          <AppText variant="caption">Minuti</AppText>
          <ChipGroup>
            {minutes.map((option) => (
              <Chip
                key={option}
                label={option < 10 ? `0${option}` : String(option)}
                selected={option === minute}
                disabled={hour === 24 && option !== 0}
                style={styles.option}
                onPress={() => onChange(hour * 60 + option)}
              />
            ))}
          </ChipGroup>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    backgroundColor: colors.surface,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: TOUCH_TARGET + 8,
    paddingHorizontal: spacing.lg,
  },
  summaryPressed: { backgroundColor: colors.sunken },
  label: { flex: 1 },
  option: { width: 48, paddingHorizontal: 0 },
  picker: {
    gap: spacing.sm,
    padding: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
