import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/theme';
import type { DateKey } from '@shared/time';

import { Button } from './button';
import { MonthCalendar } from './calendar';

type Props = {
  visible: boolean;
  value: DateKey;
  today: DateKey;
  onSelect: (dateKey: DateKey) => void;
  onClose: () => void;
};

/** Calendario in sovrimpressione per saltare a un giorno qualsiasi. */
export function DateDialog({ visible, value, today, onSelect, onClose }: Props) {
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityLabel="Chiudi il calendario"
          style={styles.backdropTarget}
          onPress={onClose}
        />
        <View style={styles.card}>
          <MonthCalendar key={value} value={value} today={today} onChange={onSelect} />
          <Button label="Chiudi" variant="ghost" size="compact" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  backdropTarget: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: radius.md + 4,
    padding: spacing.lg,
    gap: spacing.sm,
  },
});
