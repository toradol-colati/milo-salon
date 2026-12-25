import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { DayGrid, dayGridOffset, DayGridSkeleton } from '@/components/agenda/day-grid';
import { WeekGrid, WeekGridSkeleton, WeekHeader } from '@/components/agenda/week-grid';
import { WeekStrip } from '@/components/agenda/week-strip';
import { Button, IconButton } from '@/components/button';
import { ScreenTop } from '@/components/connection-notice';
import { DateDialog } from '@/components/date-dialog';
import { Segmented } from '@/components/fields';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '@/components/icons';
import { PressableScale, SlideIn, type SlideDirection } from '@/components/motion';
import { AppText } from '@/components/text';
import { setAgendaView, showAgendaDate, useAgendaState, type AgendaView } from '@/lib/agenda-store';
import { useSessionQuery } from '@/lib/convex';
import { haptics } from '@/lib/haptics';
import { useNow } from '@/lib/now';
import { colors, MAX_CONTENT_WIDTH, radius, shadow, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { agendaWindow, clipToDay, type MinuteRange } from '@shared/agenda';
import { capitalize, formatDayMonth, formatWeekRange, WEEKDAYS } from '@shared/format';
import { overlaps } from '@shared/slots';
import {
  addDays,
  dateKeyOf,
  dayBounds,
  startOfWeek,
  toShopTime,
  weekdayOf,
  type DateKey,
} from '@shared/time';

const VIEW_OPTIONS: { value: AgendaView; label: string }[] = [
  { value: 'day', label: 'Giorno' },
  { value: 'week', label: 'Settimana' },
];

export default function AgendaScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const now = useNow();
  const today = dateKeyOf(now);
  const nowMinutes = toShopTime(now).minutes;
  const { dateKey, view, followsToday } = useAgendaState();
  const weekStart = startOfWeek(dateKey);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // Cambiando giorno o settimana il contenuto entra dal lato verso cui si va.
  const anchor = view === 'day' ? dateKey : weekStart;
  const [shown, setShown] = useState({ view, anchor });
  const [direction, setDirection] = useState<SlideDirection>('none');
  if (shown.view !== view || shown.anchor !== anchor) {
    setDirection(shown.view !== view ? 'none' : anchor > shown.anchor ? 'forward' : 'back');
    setShown({ view, anchor });
  }

  // Si carica sempre la settimana intera: passare da un giorno all'altro è immediato.
  const agenda = useSessionQuery(api.agenda.range, {
    from: dayBounds(weekStart).start,
    to: dayBounds(addDays(weekStart, 6)).end,
  });
  const settings = useSessionQuery(api.settings.get);
  const loaded = agenda !== undefined && settings !== undefined;

  // L'app è rimasta aperta dalla sera prima: si passa da sola al giorno nuovo.
  useEffect(() => {
    if (followsToday && dateKey !== today) showAgendaDate(today);
  }, [followsToday, dateKey, today]);

  const window: MinuteRange | null = loaded
    ? agendaWindow(
        settings.weeklyHours,
        agenda.appointments.flatMap(
          (appointment) => clipToDay(appointment, dateKeyOf(appointment.start)) ?? [],
        ),
      )
    : null;

  // Aprendo un giorno si parte dall'ora attuale (oggi) o dall'apertura (gli altri giorni).
  const firstOpening = loaded ? settings.weeklyHours[weekdayOf(dateKey)]?.[0]?.start : undefined;
  const scrollTarget = dateKey === today ? nowMinutes - 60 : (firstOpening ?? 9 * 60) - 30;
  const scrollKey = `${view}-${dateKey}-${loaded}`;
  const appliedScrollKey = useRef('');
  useEffect(() => {
    if (window === null || view !== 'day' || appliedScrollKey.current === scrollKey) return;
    appliedScrollKey.current = scrollKey;
    scroll.current?.scrollTo({ y: dayGridOffset(window, scrollTarget), animated: false });
  }, [scrollKey, scrollTarget, view, window]);

  const counts: Record<DateKey, number> = {};
  for (const appointment of agenda?.appointments ?? []) {
    const key = dateKeyOf(appointment.start);
    counts[key] = (counts[key] ?? 0) + 1;
  }

  const day = dayBounds(dateKey);
  const dayAppointments = (agenda?.appointments ?? []).filter((appointment) =>
    overlaps(appointment, day),
  );
  const dayBlocks = (agenda?.blocks ?? []).filter((block) => overlaps(block, day));
  const showsToday = view === 'day' ? dateKey === today : weekStart === startOfWeek(today);

  // Su schermi larghi il pulsante resta accanto alla colonna dell'agenda, non nell'angolo della finestra.
  const fabRight = Math.max(0, (windowWidth - MAX_CONTENT_WIDTH) / 2) + spacing.lg;

  const openAppointment = (id: string) =>
    router.push({ pathname: '/appointment/[id]', params: { id } });
  const openDay = (target: DateKey) => showAgendaDate(target, 'day');

  return (
    <View style={styles.screen}>
      <ScreenTop />
      <View style={styles.header}>
        <View style={styles.inner}>
          <View style={styles.titleRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Scegli un giorno dal calendario"
              onPress={() => setCalendarOpen(true)}
              style={({ pressed }) => [styles.title, pressed ? styles.titlePressed : null]}
              testID="agenda-title">
              <AppText variant="overline" color={showsToday ? colors.accentText : colors.muted}>
                {view === 'week'
                  ? 'Settimana'
                  : `${capitalize(WEEKDAYS[weekdayOf(dateKey)])}${dateKey === today ? ' · oggi' : ''}`}
              </AppText>
              <View style={styles.titleDate}>
                <AppText
                  accessibilityRole="header"
                  variant="title"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={[styles.titleText, view === 'week' ? styles.titleWeek : null]}>
                  {view === 'week' ? formatWeekRange(weekStart) : formatDayMonth(dateKey)}
                </AppText>
                <ChevronDownIcon color={colors.faint} size={20} />
              </View>
            </Pressable>
            <IconButton
              icon={ChevronLeftIcon}
              label="Settimana precedente"
              onPress={() => showAgendaDate(addDays(dateKey, -7))}
              testID="agenda-prev"
            />
            <IconButton
              icon={ChevronRightIcon}
              label="Settimana successiva"
              onPress={() => showAgendaDate(addDays(dateKey, 7))}
              testID="agenda-next"
            />
          </View>
          {/* «Oggi» sta accanto al selettore e non nella riga del titolo: lì toglierebbe spazio alla data. */}
          <View style={styles.viewRow}>
            <View style={styles.flex}>
              <Segmented options={VIEW_OPTIONS} value={view} onChange={setAgendaView} />
            </View>
            {showsToday ? null : (
              <Button
                label="Oggi"
                variant="secondary"
                size="compact"
                onPress={() => showAgendaDate(today)}
                testID="agenda-today"
              />
            )}
          </View>
          {view === 'day' ? (
            <WeekStrip
              weekStart={weekStart}
              selected={dateKey}
              today={today}
              counts={counts}
              onSelect={showAgendaDate}
            />
          ) : (
            <WeekHeader weekStart={weekStart} today={today} onPressDay={openDay} />
          )}
        </View>
      </View>

      {!loaded || window === null ? (
        <View style={styles.flex}>
          <View style={styles.inner}>
            {view === 'day' ? <DayGridSkeleton /> : <WeekGridSkeleton />}
          </View>
        </View>
      ) : (
        <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.scrollContent}>
          <SlideIn key={`${view}-${anchor}`} direction={direction} style={styles.inner}>
            {view === 'day' ? (
              <>
                <DayGrid
                  dateKey={dateKey}
                  window={window}
                  bands={settings.weeklyHours[weekdayOf(dateKey)] ?? []}
                  appointments={dayAppointments}
                  blocks={dayBlocks}
                  nowMinutes={dateKey === today ? nowMinutes : null}
                  tapStepMinutes={Math.max(settings.slotStepMinutes, 15)}
                  onPressSlot={(start) =>
                    router.push({
                      pathname: '/appointment/new',
                      params: { date: dateKey, start: String(start) },
                    })
                  }
                  onLongPressSlot={(start) =>
                    router.push({
                      pathname: '/block/new',
                      params: { date: dateKey, start: String(start) },
                    })
                  }
                  onPressAppointment={openAppointment}
                  onPressBlock={() => router.navigate('/blocks')}
                />
                <AppText variant="small" style={styles.hint}>
                  Tocca un orario per inserire un appuntamento. Tieni premuto per bloccarlo.
                </AppText>
              </>
            ) : (
              <WeekGrid
                weekStart={weekStart}
                today={today}
                window={window}
                weeklyHours={settings.weeklyHours}
                appointments={agenda.appointments}
                blocks={agenda.blocks}
                nowMinutes={nowMinutes}
                onPressDay={openDay}
                onPressAppointment={openAppointment}
              />
            )}
          </SlideIn>
        </ScrollView>
      )}

      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Nuovo appuntamento"
        tooltip="Nuovo appuntamento"
        onPress={() => {
          haptics.tap();
          router.push({ pathname: '/appointment/new', params: { date: dateKey } });
        }}
        pressedScale={0.9}
        testID="agenda-add"
        style={({ pressed, hovered }) => [
          styles.fab,
          { right: fabRight },
          pressed || hovered ? styles.fabPressed : null,
        ]}>
        <PlusIcon color={colors.inkStrong} size={28} strokeWidth={2.25} />
      </PressableScale>

      <DateDialog
        visible={calendarOpen}
        value={dateKey}
        today={today}
        onSelect={(selected) => {
          showAgendaDate(selected);
          setCalendarOpen(false);
        }}
        onClose={() => setCalendarOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  viewRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, minWidth: 0 },
  titlePressed: { opacity: 0.6 },
  titleText: { flexShrink: 1 },
  // Una settimana a cavallo di due mesi è più lunga di un giorno: un corpo più piccolo.
  titleWeek: { fontSize: 24, lineHeight: 36 },
  titleDate: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  scrollContent: { paddingBottom: 96 },
  hint: { textAlign: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  fab: {
    position: 'absolute',
    bottom: spacing.lg,
    width: 60,
    height: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  fabPressed: { backgroundColor: colors.accentPressed },
});
