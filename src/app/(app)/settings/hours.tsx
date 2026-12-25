import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Notice, useFeedback } from '@/components/feedback';
import { FormSkeleton, SwitchRow } from '@/components/fields';
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, TrashIcon } from '@/components/icons';
import { goBack, Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';
import { TimeField } from '@/components/time-field';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { colors, radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { DEFAULT_WEEKLY_HOURS } from '@shared/defaults';
import { capitalize, formatMinutes, WEEKDAYS } from '@shared/format';
import {
  MAX_BANDS_PER_DAY,
  validateWeeklyHours,
  type OpeningBand,
  type WeeklyHours,
} from '@shared/slots';
import { DAY_MINUTES } from '@shared/time';

const CLOSED_WEEK: WeeklyHours = [[], [], [], [], [], [], []];

/** Le fasce di un giorno in ordine di orario, così come verranno salvate. */
function sortBands(bands: OpeningBand[]): OpeningBand[] {
  return [...bands].sort((a, b) => a.start - b.start);
}

/** Il problema delle fasce di un giorno, oppure `null` se vanno bene. */
function dayProblem(bands: OpeningBand[]): string | null {
  return validateWeeklyHours([sortBands(bands), ...CLOSED_WEEK.slice(1)]);
}

function sameHours(a: WeeklyHours, b: WeeklyHours): boolean {
  return (
    a.length === b.length &&
    a.every(
      (bands, day) =>
        bands.length === b[day].length &&
        bands.every((band, index) => band.start === b[day][index].start && band.end === b[day][index].end),
    )
  );
}

function describeDay(bands: OpeningBand[]): string {
  if (bands.length === 0) return 'Chiuso';
  return sortBands(bands)
    .map((band) => `${formatMinutes(band.start)} – ${formatMinutes(band.end)}`)
    .join(' · ');
}

export default function HoursScreen() {
  const settings = useSessionQuery(api.settings.get);
  if (settings === undefined) {
    return (
      <Screen header={<ScreenHeader title="Orari di apertura" />}>
        <FormSkeleton fields={6} label="Carico gli orari" />
      </Screen>
    );
  }
  return <HoursForm initial={settings.weeklyHours} slotStepMinutes={settings.slotStepMinutes} />;
}

function HoursForm({ initial, slotStepMinutes }: { initial: WeeklyHours; slotStepMinutes: number }) {
  const feedback = useFeedback();
  const updateSettings = useMutation(api.settings.update);
  const [hours, setHours] = useState<WeeklyHours>(() =>
    initial.map((bands) => bands.map((band) => ({ start: band.start, end: band.end }))),
  );
  const [openDay, setOpenDay] = useState<number | null>(null);
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const minuteStep = slotStepMinutes % 15 === 0 ? 15 : 5;
  const normalized = hours.map(sortBands);
  const firstInvalidDay = hours.findIndex((bands) => dayProblem(bands) !== null);
  const changed = !sameHours(normalized, initial);

  function setDay(day: number, bands: OpeningBand[]) {
    setHours(hours.map((current, index) => (index === day ? bands : current)));
    setFailure(null);
  }

  function setBand(day: number, bandIndex: number, band: OpeningBand) {
    setDay(
      day,
      hours[day].map((current, index) => (index === bandIndex ? band : current)),
    );
  }

  /** Riaprendo un giorno si riparte dagli orari di un altro giorno aperto. */
  function reopen(day: number) {
    const template =
      hours.find((bands, index) => index !== day && bands.length > 0) ?? DEFAULT_WEEKLY_HOURS[0];
    setDay(
      day,
      template.map((band) => ({ ...band })),
    );
  }

  function addBand(day: number) {
    const bands = sortBands(hours[day]);
    const lastEnd = bands[bands.length - 1]?.end ?? 8 * 60;
    const start = Math.min(lastEnd + 60, DAY_MINUTES - 60);
    setDay(day, [...bands, { start, end: Math.min(start + 180, DAY_MINUTES) }]);
  }

  function copyToOpenDays(day: number) {
    setHours(
      hours.map((bands, index) =>
        index === day || bands.length === 0 ? bands : hours[day].map((band) => ({ ...band })),
      ),
    );
    setFailure(null);
    feedback.toast('Orari copiati sugli altri giorni aperti');
  }

  const save = () =>
    runSave(async () => {
      setFailure(null);
      try {
        await updateSettings({ weeklyHours: normalized });
        feedback.toast('Orari salvati');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Orari di apertura" />}
      contentStyle={styles.content}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          {firstInvalidDay >= 0 ? (
            <Notice tone="danger">{`Controlla gli orari di ${WEEKDAYS[firstInvalidDay]}.`}</Notice>
          ) : null}
          <Button
            label="Salva orari"
            disabled={!changed || firstInvalidDay >= 0}
            loading={saving}
            onPress={() => void save()}
            testID="hours-save"
          />
        </>
      }>
      <AppText variant="small">
        Fuori da questi orari l’agenda ti avvisa prima di inserire un appuntamento. Quelli già
        presi restano dove sono.
      </AppText>

      {hours.map((bands, day) => {
        const expanded = openDay === day;
        const problem = dayProblem(bands);
        const sorted = sortBands(bands);
        const lastEnd = sorted[sorted.length - 1]?.end ?? 0;
        const Chevron = expanded ? ChevronUpIcon : ChevronDownIcon;
        return (
          <View key={WEEKDAYS[day]} style={styles.day}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`${capitalize(WEEKDAYS[day])}: ${describeDay(bands)}`}
              onPress={() => setOpenDay(expanded ? null : day)}
              testID={`hours-day-${day}`}
              style={({ pressed }) => [styles.dayHeader, pressed ? styles.dayHeaderPressed : null]}>
              <View style={styles.dayText}>
                <AppText variant="bodyStrong">{capitalize(WEEKDAYS[day])}</AppText>
                <AppText
                  variant="small"
                  color={problem ? colors.danger : bands.length === 0 ? colors.faint : colors.muted}>
                  {problem ? 'Da correggere' : describeDay(bands)}
                </AppText>
              </View>
              <Chevron color={colors.faint} size={20} />
            </Pressable>

            {expanded ? (
              <View style={styles.dayBody}>
                <SwitchRow
                  label="Aperto"
                  value={bands.length > 0}
                  onChange={(open) => (open ? reopen(day) : setDay(day, []))}
                />
                {bands.map((band, bandIndex) => (
                  <View key={bandIndex} style={styles.band}>
                    {bands.length > 1 ? (
                      <View style={styles.bandHeader}>
                        <AppText variant="overline" style={styles.flex}>
                          {`Fascia ${bandIndex + 1}`}
                        </AppText>
                        <IconButton
                          icon={TrashIcon}
                          label={`Togli la fascia ${bandIndex + 1}`}
                          color={colors.danger}
                          onPress={() =>
                            setDay(
                              day,
                              bands.filter((_, index) => index !== bandIndex),
                            )
                          }
                        />
                      </View>
                    ) : null}
                    <TimeField
                      label="Apre alle"
                      value={band.start}
                      minuteStep={minuteStep}
                      onChange={(start) => setBand(day, bandIndex, { ...band, start })}
                    />
                    <TimeField
                      label="Chiude alle"
                      value={band.end}
                      minuteStep={minuteStep}
                      allowEndOfDay
                      onChange={(end) => setBand(day, bandIndex, { ...band, end })}
                    />
                  </View>
                ))}
                {problem ? <Notice tone="danger">{problem}</Notice> : null}
                {bands.length > 0 ? (
                  <View style={styles.dayActions}>
                    {bands.length < MAX_BANDS_PER_DAY && lastEnd <= DAY_MINUTES - 120 ? (
                      <Button
                        label="Aggiungi una fascia"
                        icon={PlusIcon}
                        variant="secondary"
                        size="compact"
                        onPress={() => addBand(day)}
                      />
                    ) : null}
                    {problem ? null : (
                      <Button
                        label="Copia sugli altri giorni aperti"
                        variant="ghost"
                        size="compact"
                        onPress={() => copyToOpenDays(day)}
                      />
                    )}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: spacing.md },
  day: {
    backgroundColor: colors.surface,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  dayHeaderPressed: { backgroundColor: colors.sunken },
  dayText: { flex: 1, gap: 2 },
  dayBody: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  band: { gap: spacing.sm },
  bandHeader: { flexDirection: 'row', alignItems: 'center' },
  dayActions: { gap: spacing.sm },
});
