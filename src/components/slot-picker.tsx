import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useSessionQuery } from '@/lib/convex';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatTime } from '@shared/format';
import { freeSlotStarts, overlaps } from '@shared/slots';
import {
  dateKeyOf,
  dayBounds,
  fromShopTime,
  MINUTE_MS,
  toShopTime,
  weekdayOf,
  type DateKey,
} from '@shared/time';

import { Button } from './button';
import { Chip, ChipGroup } from './fields';
import { AppText } from './text';
import { TimeField } from './time-field';

type Props = {
  dateKey: DateKey;
  durationMinutes: number;
  /** Orario scelto, come istante UTC. */
  value: number | null;
  onChange: (start: number) => void;
  /** L'appuntamento che si sta spostando: il suo orario attuale conta come libero. */
  excludeAppointmentId?: Id<'appointments'>;
  now: number;
};

const NOON = 13 * 60;

/** Gli orari liberi di un giorno per un servizio di una certa durata. */
export function SlotPicker({
  dateKey,
  durationMinutes,
  value,
  onChange,
  excludeAppointmentId,
  now,
}: Props) {
  const { start: from, end: to } = dayBounds(dateKey);
  const agenda = useSessionQuery(api.agenda.range, { from, to });
  const settings = useSessionQuery(api.settings.get);
  const [customOpen, setCustomOpen] = useState(false);

  if (agenda === undefined || settings === undefined) {
    return <ActivityIndicator color={colors.accent} style={styles.loading} />;
  }

  const busy = [
    ...agenda.appointments.filter((appointment) => appointment._id !== excludeAppointmentId),
    ...agenda.blocks,
  ].map(({ start, end }) => ({ start, end }));
  const isToday = dateKey === dateKeyOf(now);
  const free = freeSlotStarts({
    dateKey,
    weeklyHours: settings.weeklyHours,
    busy,
    durationMinutes,
    stepMinutes: settings.slotStepMinutes,
    // Oggi si nascondono gli orari passati, tranne quello appena iniziato (cliente arrivato adesso).
    notBefore: isToday ? now - settings.slotStepMinutes * MINUTE_MS : undefined,
  });
  const morning = free.filter((start) => toShopTime(start).minutes < NOON);
  const afternoon = free.filter((start) => toShopTime(start).minutes >= NOON);
  const valueIsListed = value !== null && free.includes(value);

  let emptyReason: string | null = null;
  if (free.length === 0) {
    const isClosed = (settings.weeklyHours[weekdayOf(dateKey)] ?? []).length === 0;
    const isBlocked = agenda.blocks.some((block) => overlaps(block, { start: from, end: to }));
    emptyReason = isClosed
      ? 'Il negozio è chiuso in questo giorno.'
      : isBlocked
        ? 'In questo giorno c’è un blocco e non restano orari liberi.'
        : isToday
          ? 'Per oggi non restano orari liberi.'
          : 'Non ci sono orari liberi in questo giorno.';
  }

  const group = (title: string, starts: number[]) =>
    starts.length === 0 ? null : (
      <View style={styles.group}>
        <AppText variant="caption">{title}</AppText>
        <ChipGroup>
          {starts.map((start) => (
            <Chip
              key={start}
              label={formatTime(start)}
              selected={start === value}
              style={styles.slot}
              onPress={() => onChange(start)}
              testID={`slot-${formatTime(start)}`}
            />
          ))}
        </ChipGroup>
      </View>
    );

  return (
    <View style={styles.container}>
      {value !== null && !valueIsListed ? (
        <View style={styles.group}>
          <AppText variant="caption">Orario scelto (fuori dagli orari liberi)</AppText>
          <ChipGroup>
            <Chip label={formatTime(value)} selected style={styles.slot} onPress={() => {}} />
          </ChipGroup>
        </View>
      ) : null}
      {emptyReason ? <AppText variant="small">{emptyReason}</AppText> : null}
      {group('Mattina', morning)}
      {group('Pomeriggio', afternoon)}
      {customOpen ? (
        <TimeField
          label="Altro orario"
          value={value !== null && dateKeyOf(value) === dateKey ? toShopTime(value).minutes : 9 * 60}
          minuteStep={Math.min(settings.slotStepMinutes, 15)}
          defaultOpen
          onChange={(minutes) => onChange(fromShopTime(dateKey, minutes))}
        />
      ) : (
        <Button
          label="Scegli un altro orario"
          variant="ghost"
          size="compact"
          onPress={() => {
            setCustomOpen(true);
            // L'orario mostrato nel campo è già quello scelto: si parte dall'apertura del giorno.
            if (value === null) {
              const opening = settings.weeklyHours[weekdayOf(dateKey)]?.[0]?.start ?? 9 * 60;
              onChange(fromShopTime(dateKey, opening));
            }
          }}
          style={styles.customButton}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  loading: { paddingVertical: spacing.xl },
  group: { gap: spacing.sm },
  slot: { width: 72, paddingHorizontal: 0 },
  customButton: { alignSelf: 'flex-start', marginLeft: -spacing.lg },
});
