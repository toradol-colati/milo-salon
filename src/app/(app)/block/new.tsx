import { useMutation } from 'convex/react';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, HoldButton } from '@/components/button';
import { MonthCalendar, type DateRange } from '@/components/calendar';
import { Card, CardList, ListRow } from '@/components/card';
import { Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, Segmented, TextField } from '@/components/fields';
import { PhoneIcon } from '@/components/icons';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { TimeField } from '@/components/time-field';
import { showAgendaDate } from '@/lib/agenda-store';
import { countAppointments } from '@/lib/appointments';
import { callPhone } from '@/lib/call';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useNow } from '@/lib/now';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatDateLong, formatDateSpan, formatDateTime, formatMinutes } from '@shared/format';
import {
  dateKeyOf,
  dayBounds,
  diffDays,
  fromShopTime,
  isValidDateKey,
  toShopTime,
  type DateKey,
} from '@shared/time';

type Mode = 'hours' | 'days';

const MODES: { value: Mode; label: string }[] = [
  { value: 'hours', label: 'Alcune ore' },
  { value: 'days', label: 'Giorni interi' },
];

const REASONS: Record<Mode, string[]> = {
  hours: ['Pausa', 'Commissione', 'Visita medica'],
  days: ['Ferie', 'Festività', 'Malattia'],
};

export default function NewBlockScreen() {
  const params = useLocalSearchParams<{ mode?: string; date?: string; start?: string }>();
  const now = useNow();
  const today = dateKeyOf(now);
  const feedback = useFeedback();
  const createBlock = useMutation(api.blocks.create);

  const [mode, setMode] = useState<Mode>(params.mode === 'days' ? 'days' : 'hours');
  const [dateKey, setDateKey] = useState<DateKey>(() =>
    params.date && isValidDateKey(params.date) ? params.date : dateKeyOf(Date.now()),
  );
  // Aprendo la schermata da un orario dell'agenda si parte da lì, per un'ora.
  const [startMinutes, setStartMinutes] = useState(() => {
    const instant = Number(params.start);
    if (params.start && Number.isSafeInteger(instant)) return toShopTime(instant).minutes;
    return Math.min(23, Math.floor(toShopTime(Date.now()).minutes / 60) + 1) * 60;
  });
  const [endMinutes, setEndMinutes] = useState(() => Math.min(startMinutes + 60, 24 * 60));
  const [range, setRange] = useState<DateRange>(() => ({ from: dateKey, to: dateKey }));
  const [reason, setReason] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [saving, setSaving] = useState<'cancel' | 'keep' | null>(null);
  // Lo stato da solo non ferma due tocchi ravvicinati: arrivano prima che lo schermo si aggiorni.
  const running = useRef(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const interval =
    mode === 'hours'
      ? { start: fromShopTime(dateKey, startMinutes), end: fromShopTime(dateKey, endMinutes) }
      : { start: dayBounds(range.from).start, end: dayBounds(range.to).end };
  const isValid = interval.end > interval.start;
  const affected = useSessionQuery(api.blocks.affected, isValid ? interval : 'skip');
  const dayCount = diffDays(range.from, range.to) + 1;

  async function save(cancelAppointments: boolean) {
    if (running.current) return;
    running.current = true;
    setSaving(cancelAppointments ? 'cancel' : 'keep');
    setFailure(null);
    try {
      const result = await createBlock({
        ...interval,
        allDay: mode === 'days',
        reason: reason.trim() || undefined,
        cancelAppointments,
      });
      showAgendaDate(mode === 'hours' ? dateKey : range.from, 'day');
      feedback.toast(
        result.cancelled > 0
          ? `Orario bloccato, ${countAppointments(result.cancelled)} ${result.cancelled === 1 ? 'disdetto' : 'disdetti'}`
          : 'Orario bloccato',
      );
      goBack();
    } catch (error) {
      setFailure(reportError(error));
    } finally {
      running.current = false;
      setSaving(null);
    }
  }

  return (
    <Screen
      header={<ScreenHeader title="Nuova chiusura" leading="close" />}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          {affected !== undefined && affected.length > 0 ? (
            <>
              <HoldButton
                label={`Blocca e disdici ${countAppointments(affected.length)}`}
                variant="dark"
                disabled={!isValid || saving === 'keep'}
                loading={saving === 'cancel'}
                onConfirm={() => void save(true)}
                testID="block-save-cancel"
              />
              <Button
                label="Blocca senza disdire"
                variant="secondary"
                disabled={!isValid || saving !== null}
                loading={saving === 'keep'}
                onPress={() => void save(false)}
                testID="block-save-keep"
              />
            </>
          ) : (
            <Button
              label={mode === 'days' ? 'Chiudi in questi giorni' : 'Blocca questo orario'}
              disabled={!isValid || affected === undefined}
              loading={saving !== null}
              onPress={() => void save(false)}
              testID="block-save"
            />
          )}
        </>
      }>
      <Segmented options={MODES} value={mode} onChange={setMode} />

      {mode === 'hours' ? (
        <Section
          title="Quando"
          action={
            <Button
              label={calendarOpen ? 'Chiudi calendario' : 'Cambia giorno'}
              variant="ghost"
              size="compact"
              onPress={() => setCalendarOpen(!calendarOpen)}
            />
          }>
          <AppText variant="subheading">{formatDateLong(dateKey)}</AppText>
          {calendarOpen ? (
            <Card>
              <MonthCalendar
                value={dateKey}
                today={today}
                onChange={(selected) => {
                  setDateKey(selected);
                  setCalendarOpen(false);
                }}
              />
            </Card>
          ) : null}
          <TimeField
            label="Dalle"
            value={startMinutes}
            onChange={(minutes) => {
              setStartMinutes(minutes);
              // La fine segue l'inizio, tenendo la stessa durata.
              if (endMinutes <= minutes) {
                setEndMinutes(Math.min(minutes + (endMinutes - startMinutes || 60), 24 * 60));
              }
            }}
          />
          <TimeField label="Alle" value={endMinutes} onChange={setEndMinutes} allowEndOfDay />
          {isValid ? null : (
            <Notice tone="danger">La fine deve venire dopo l’inizio.</Notice>
          )}
        </Section>
      ) : (
        <Section title="Quali giorni">
          <Card>
            <MonthCalendar mode="range" value={range} today={today} onChange={setRange} />
          </Card>
          <AppText variant="subheading">
            {formatDateSpan(range.from, range.to)} · {dayCount === 1 ? '1 giorno' : `${dayCount} giorni`}
          </AppText>
          <AppText variant="small">
            Tocca il primo giorno e poi l’ultimo. Per un giorno solo basta un tocco.
          </AppText>
        </Section>
      )}

      <Section title="Motivo">
        <TextField
          placeholder="Facoltativo"
          accessibilityLabel="Motivo"
          value={reason}
          onChangeText={setReason}
          maxLength={80}
          testID="block-reason"
        />
        <ChipGroup>
          {REASONS[mode].map((option) => (
            <Chip
              key={option}
              label={option}
              selected={reason === option}
              onPress={() => setReason(reason === option ? '' : option)}
            />
          ))}
        </ChipGroup>
      </Section>

      {affected !== undefined && affected.length > 0 ? (
        <Section title="Appuntamenti già presi">
          <Notice
            tone="warning"
            title={`${countAppointments(affected.length)} ${affected.length === 1 ? 'cade' : 'cadono'} in questo periodo`}>
            Puoi disdirli adesso oppure lasciarli dove sono. Se li disdici, chi ha un account
            riceve un’email; gli altri avvisali tu.
          </Notice>
          <CardList>
            {affected.map((appointment) => (
              <ListRow
                key={appointment._id}
                title={appointment.clientName}
                subtitle={`${formatDateTime(appointment.start)} · ${appointment.serviceName}`}
                icon={appointment.clientPhone ? PhoneIcon : undefined}
                right={<View />}
                onPress={
                  appointment.clientPhone
                    ? () => void callPhone(appointment.clientPhone)
                    : undefined
                }
              />
            ))}
          </CardList>
        </Section>
      ) : mode === 'hours' && isValid ? (
        <AppText variant="small" style={{ marginTop: -spacing.md }}>
          Dalle {formatMinutes(startMinutes)} alle {formatMinutes(endMinutes)} non si potranno
          prendere appuntamenti.
        </AppText>
      ) : null}
    </Screen>
  );
}
