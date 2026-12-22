import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, spacing } from '@/theme';

import { ChevronRightIcon, type IconComponent } from './icons';
import { Bone, Skeleton } from './motion';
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
  /** `danger` per le righe che eliminano qualcosa. */
  tone?: 'default' | 'danger';
  testID?: string;
};

export function ListRow({ title, subtitle, icon: Icon, right, onPress, tone = 'default', testID }: RowProps) {
  const ink = tone === 'danger' ? colors.danger : colors.inkStrong;
  const content = (
    <>
      {Icon ? (
        <View style={[styles.rowIcon, tone === 'danger' ? styles.rowIconDanger : null]}>
          <Icon color={ink} size={20} strokeWidth={2} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <AppText variant="bodyStrong" numberOfLines={1} color={tone === 'danger' ? ink : undefined}>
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
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.row,
        hovered ? styles.rowHovered : null,
        pressed ? styles.rowPressed : null,
      ]}>
      {content}
    </Pressable>
  );
}

/** Un elenco di righe mentre arriva: la stessa scheda, con le sagome al posto dei testi. */
export function CardListSkeleton({ rows = 5, label }: { rows?: number; label?: string }) {
  return (
    <Skeleton label={label}>
      <View style={styles.card}>
        {Array.from({ length: rows }, (_, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <View style={styles.row}>
              <View style={styles.skeletonText}>
                <Bone width={`${52 - (index % 3) * 9}%`} height={15} />
                <Bone width={`${32 + (index % 2) * 9}%`} height={11} />
              </View>
            </View>
          </Fragment>
        ))}
      </View>
    </Skeleton>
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
    borderRadius: radius.card,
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
    minHeight: 62,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowHovered: { backgroundColor: colors.background },
  rowPressed: { backgroundColor: colors.sunken },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconDanger: { backgroundColor: colors.dangerTint },
  rowText: { flex: 1, gap: 2 },
  skeletonText: { flex: 1, gap: spacing.sm },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
});
