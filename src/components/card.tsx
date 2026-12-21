import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, spacing } from '@/theme';

import { ChevronRightIcon, type IconComponent } from './icons';
import { AppText } from './text';

export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  return <View style={[styles.card, padded ? styles.padded : null, style]}>{children}</View>;
}

/** Scheda che contiene righe, separate da una linea sottile. */
export function CardList({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const rows = Children.toArray(children);
  return (
    <View style={[styles.card, style]}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={styles.divider} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  icon?: IconComponent;
  /** Contenuto a destra al posto della freccia. */
  right?: ReactNode;
  onPress?: () => void;
  testID?: string;
};

export function ListRow({ title, subtitle, icon: Icon, right, onPress, testID }: RowProps) {
  const content = (
    <>
      {Icon ? (
        <View style={styles.rowIcon}>
          <Icon color={colors.inkStrong} size={20} strokeWidth={2} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="small" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ?? (onPress ? <ChevronRightIcon color={colors.faint} size={20} /> : null)}
    </>
  );
  if (!onPress) {
    return <View style={styles.row}>{content}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}>
      {content}
    </Pressable>
  );
}

/** Piccola etichetta colorata: stato di un appuntamento, numero di assenze. */
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'accent' | 'green' | 'danger';
}) {
  const tones = {
    neutral: { background: colors.sunken, color: colors.muted },
    accent: { background: colors.accentTint, color: colors.accentDark },
    green: { background: colors.greenTint, color: colors.green },
    danger: { background: colors.dangerTint, color: colors.danger },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: tones.background }]}>
      <AppText variant="caption" color={tones.color} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  padded: { padding: spacing.lg, gap: spacing.md },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowPressed: { backgroundColor: colors.sunken },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
});
