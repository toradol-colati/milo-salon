import { useMutation } from 'convex/react';
import { useState } from 'react';

import { Button } from '@/components/button';
import { Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, FormSkeleton } from '@/components/fields';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import type { Settings } from '@/lib/types';
import { api } from '@convex/_generated/api';
import { DEFAULT_REMINDER_HOURS, SLOT_STEP_OPTIONS } from '@shared/defaults';
import { formatDuration, formatMinutes } from '@shared/format';

const ADVANCE_OPTIONS = [0, 30, 60, 120, 240, 24 * 60];
const NOTICE_OPTIONS = [0, 60, 120, 180, 360, 12 * 60, 24 * 60];
const HORIZON_OPTIONS = [7, 14, 30, 60, 90];
const MAX_BOOKINGS_OPTIONS = [1, 2, 3, 5];
const NO_SHOW_OPTIONS = [0, 2, 3, 5];
const REMINDER_OPTIONS = [0, 3, 24, 48];

type Rules = Pick<
  Settings,
  | 'slotStepMinutes'
  | 'minAdvanceMinutes'
  | 'cancellationNoticeMinutes'
  | 'bookingHorizonDays'
  | 'maxFutureBookingsPerClient'
> &
  Required<Pick<Settings, 'noShowLimit' | 'reminderHours'>>;

/** Le scelte proposte, più il valore salvato se non è tra quelle. */
function withCurrent(options: number[], current: number): number[] {
  return options.includes(current) ? options : [...options, current].sort((a, b) => a - b);
}

function Choice({
  title,
  explanation,
  options,
  value,
  format,
  onChange,
  testID,
}: {
  title: string;
  explanation: string;
  options: number[];
  value: number;
  format: (option: number) => string;
  onChange: (option: number) => void;
  testID: string;
}) {
  return (
    <Section title={title}>
      <ChipGroup>
        {withCurrent(options, value).map((option) => (
          <Chip
            key={option}
            label={format(option)}
            selected={option === value}
            onPress={() => onChange(option)}
            testID={`${testID}-${option}`}
          />
        ))}
      </ChipGroup>
      <AppText variant="small">{explanation}</AppText>
    </Section>
  );
}

export default function RulesScreen() {
  const settings = useSessionQuery(api.settings.get);
  if (settings === undefined) {
    return (
      <Screen header={<ScreenHeader title="Regole dell’agenda" />}>
        <FormSkeleton fields={4} label="Carico le regole" />
      </Screen>
    );
  }
  return <RulesForm initial={settings} />;
}

function RulesForm({ initial }: { initial: Settings }) {
  const feedback = useFeedback();
  const updateSettings = useMutation(api.settings.update);
  const [saved] = useState<Rules>({
    slotStepMinutes: initial.slotStepMinutes,
    minAdvanceMinutes: initial.minAdvanceMinutes,
    cancellationNoticeMinutes: initial.cancellationNoticeMinutes,
    bookingHorizonDays: initial.bookingHorizonDays,
    maxFutureBookingsPerClient: initial.maxFutureBookingsPerClient,
    noShowLimit: initial.noShowLimit ?? 0,
    reminderHours: initial.reminderHours ?? DEFAULT_REMINDER_HOURS,
  });
  const [rules, setRules] = useState(saved);
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const changed = (Object.keys(rules) as (keyof Rules)[]).some((key) => rules[key] !== saved[key]);

  function change(patch: Partial<Rules>) {
    setRules({ ...rules, ...patch });
    setFailure(null);
  }

  const save = () =>
    runSave(async () => {
      setFailure(null);
      try {
        await updateSettings(rules);
        feedback.toast('Regole salvate');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  const step = rules.slotStepMinutes;
  const firstSlot = initial.weeklyHours.find((bands) => bands.length > 0)?.[0]?.start ?? 9 * 60;
  const exampleSlots = [0, 1, 2].map((index) => formatMinutes(firstSlot + index * step)).join(', ');

  return (
    <Screen
      header={<ScreenHeader title="Regole dell’agenda" />}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          <Button
            label="Salva regole"
            disabled={!changed}
            loading={saving}
            onPress={() => void save()}
            testID="rules-save"
          />
        </>
      }>
      <Choice
        title="Un orario ogni"
        explanation={`Gli orari proposti per un appuntamento saranno ${exampleSlots} e così via.`}
        options={SLOT_STEP_OPTIONS}
        value={rules.slotStepMinutes}
        format={formatDuration}
        onChange={(slotStepMinutes) => change({ slotStepMinutes })}
        testID="rules-step"
      />

      <Notice title="Da qui in giù, solo per chi prenota dall’app">
        Queste regole non valgono per gli appuntamenti che inserisci tu.
      </Notice>

      <Choice
        title="Anticipo minimo"
        explanation="Un orario si può prenotare solo con almeno questo anticipo."
        options={ADVANCE_OPTIONS}
        value={rules.minAdvanceMinutes}
        format={(option) => (option === 0 ? 'Nessuno' : formatDuration(option))}
        onChange={(minAdvanceMinutes) => change({ minAdvanceMinutes })}
        testID="rules-advance"
      />
      <Choice
        title="Preavviso per spostare o disdire"
        explanation="Il cliente può spostare o disdire da solo fino a questo tempo prima. Dopo deve chiamarti."
        options={NOTICE_OPTIONS}
        value={rules.cancellationNoticeMinutes}
        format={(option) => (option === 0 ? 'Nessuno' : formatDuration(option))}
        onChange={(cancellationNoticeMinutes) => change({ cancellationNoticeMinutes })}
        testID="rules-notice"
      />
      <Choice
        title="Prenotabile fino a"
        explanation="Fin dove arriva il calendario che vedono i clienti."
        options={HORIZON_OPTIONS}
        value={rules.bookingHorizonDays}
        format={(option) => `${option} giorni`}
        onChange={(bookingHorizonDays) => change({ bookingHorizonDays })}
        testID="rules-horizon"
      />
      <Choice
        title="Prenotazioni per cliente"
        explanation="Quanti appuntamenti futuri può avere un cliente allo stesso tempo."
        options={MAX_BOOKINGS_OPTIONS}
        value={rules.maxFutureBookingsPerClient}
        format={String}
        onChange={(maxFutureBookingsPerClient) => change({ maxFutureBookingsPerClient })}
        testID="rules-max"
      />
      <Choice
        title="Assenze"
        explanation="Dopo queste assenze il cliente non prenota più da solo: deve chiamarti."
        options={NO_SHOW_OPTIONS}
        value={rules.noShowLimit}
        format={(option) => (option === 0 ? 'Nessun limite' : String(option))}
        onChange={(noShowLimit) => change({ noShowLimit })}
        testID="rules-no-show"
      />
      <Choice
        title="Promemoria per email"
        explanation="Quanto prima dell’appuntamento arriva. Ogni cliente può spegnerlo dal suo profilo."
        options={REMINDER_OPTIONS}
        value={rules.reminderHours}
        format={(option) => (option === 0 ? 'Mai' : `${option} ore prima`)}
        onChange={(reminderHours) => change({ reminderHours })}
        testID="rules-reminder"
      />
    </Screen>
  );
}
