import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Notice, useFeedback } from '@/components/feedback';
import { SwitchRow, TextField, type TextFieldRef } from '@/components/fields';
import { EyeIcon, EyeOffIcon } from '@/components/icons';
import { goBack, Screen, ScreenHeader } from '@/components/screen';
import { authClient, changingSession } from '@/lib/auth-client';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { colors, spacing } from '@/theme';
import { MIN_PASSWORD_LENGTH } from '@shared/defaults';

export default function PasswordScreen() {
  const feedback = useFeedback();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [visible, setVisible] = useState(false);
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

  const eye = (
    <IconButton
      icon={visible ? EyeOffIcon : EyeIcon}
      label={visible ? 'Nascondi le password' : 'Mostra le password'}
      color={colors.muted}
      onPress={() => setVisible((shown) => !shown)}
      style={styles.eye}
    />
  );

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
      <TextField
        label="Password di adesso"
        value={current}
        onChangeText={(text) => {
          setCurrent(text);
          setError(null);
        }}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoComplete="current-password"
        autoCorrect={false}
        textContentType="password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => nextInput.current?.focus()}
        right={eye}
        testID="password-current"
      />
      <TextField
        ref={nextInput}
        label="Password nuova"
        hint={`Almeno ${MIN_PASSWORD_LENGTH} caratteri. Tre o quattro parole di fila si ricordano meglio di una sigla.`}
        value={next}
        onChangeText={(text) => {
          setNext(text);
          setError(null);
        }}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoComplete="new-password"
        autoCorrect={false}
        textContentType="newPassword"
        returnKeyType="go"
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
  eye: { marginRight: -spacing.md },
});
