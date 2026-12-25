import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { authClient, changingSession } from '@/lib/auth-client';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';
import { MIN_PASSWORD_LENGTH } from '@shared/defaults';

import { PasswordField } from './auth-form';
import { Button } from './button';
import { Notice, useFeedback } from './feedback';
import { SwitchRow, type TextFieldRef } from './fields';
import { goBack, Screen, ScreenHeader } from './screen';

/** Cambio password, uguale per chi lavora in negozio e per i clienti. */
export function PasswordScreen() {
  const feedback = useFeedback();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [leaveOthers, setLeaveOthers] = useState(true);
  const [saving, run] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const nextInput = useRef<TextFieldRef>(null);

  const canSave = current.length > 0 && next.length >= MIN_PASSWORD_LENGTH;

  const save = () =>
    run(async () => {
      if (!canSave) return;
      setError(null);
      try {
        // Scollegando gli altri dispositivi anche questo riceve una sessione nuova.
        const result = await changingSession(() =>
          authClient.changePassword({
            currentPassword: current,
            newPassword: next,
            revokeOtherSessions: leaveOthers,
          }),
        );
        if (result.error) {
          haptics.error();
          setError(describeAuthError(result.error));
          return;
        }
        feedback.toast('Password cambiata');
        goBack();
      } catch {
        haptics.error();
        setError(describeAuthError(null));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Cambia password" />}
      contentStyle={styles.content}
      footer={
        <>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button
            label="Cambia password"
            disabled={!canSave}
            loading={saving}
            onPress={() => void save()}
            testID="password-save"
          />
        </>
      }>
      <PasswordField
        label="Password di adesso"
        value={current}
        onChangeText={(text) => {
          setCurrent(text);
          setError(null);
        }}
        onSubmitEditing={() => nextInput.current?.focus()}
        testID="password-current"
      />
      <PasswordField
        ref={nextInput}
        fresh
        label="Password nuova"
        value={next}
        onChangeText={(text) => {
          setNext(text);
          setError(null);
        }}
        onSubmitEditing={() => void save()}
        testID="password-new"
      />
      <SwitchRow
        label="Scollega gli altri dispositivi"
        detail="Chi era entrato con la password di prima deve rientrare con quella nuova."
        value={leaveOthers}
        onChange={setLeaveOthers}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg },
});
