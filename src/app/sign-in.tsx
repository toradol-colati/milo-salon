import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Brand,
  CODE_LENGTH,
  CodeField,
  codeSentTo,
  EmailCodeForm,
  EmailField,
  PasswordField,
} from '@/components/auth-form';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { TextField, type TextFieldRef } from '@/components/fields';
import { MailIcon, ScissorsIcon, ShieldCheckIcon } from '@/components/icons';
import { Reveal } from '@/components/motion';
import { Screen, ScreenHeader } from '@/components/screen';
import { confirmCode, normalizeEmail, requestCode, signIn } from '@/lib/account';
import { authClient, useEndedElsewhere } from '@/lib/auth-client';
import { describeAuthError, type AuthFailure } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';

/**
 * Primo passo: email e password. Poi, solo se serve: il codice dell'app di
 * autenticazione (`code`, `backup`), oppure quello per confermare l'email di
 * chi si era registrato senza finire (`verify`).
 */
type Step = 'password' | 'code' | 'backup' | 'verify';

export default function SignInScreen() {
  // Chi arriva da «Password dimenticata» con la verifica attiva riparte dal codice.
  const params = useLocalSearchParams<{ step?: string }>();
  const [step, setStep] = useState<Step>(params.step === 'code' ? 'code' : 'password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, run] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<TextFieldRef>(null);
  const endedElsewhere = useEndedElsewhere();
  const address = normalizeEmail(email);

  const fail = (failure: AuthFailure | null | undefined) => {
    haptics.error();
    setError(describeAuthError(failure));
  };

  const goTo = (next: Step) => {
    setStep(next);
    setCode('');
    setError(null);
  };

  const canSubmit = address.length > 0 && password.length > 0;

  const submitPassword = () =>
    run(async () => {
      if (!canSubmit) return;
      setError(null);
      const { failure, next } = await signIn(address, password);
      if (failure?.code === 'EMAIL_NOT_VERIFIED') {
        const refused = await requestCode(address);
        if (refused) fail(refused);
        else goTo('verify');
      } else if (failure) {
        fail(failure);
      } else if (next === 'second-step') {
        goTo('code');
      }
      // Se l'accesso riesce non c'è altro da fare: la navigazione cambia da sola.
    });

  const verifyEmail = async (otp: string) =>
    (await confirmCode({ email: address, otp, password })) ??
    (await signIn(address, password)).failure;

  const submitCode = (value: string) =>
    run(async () => {
      setError(null);
      try {
        const result =
          step === 'backup'
            ? await authClient.twoFactor.verifyBackupCode({ code: value.trim() })
            : await authClient.twoFactor.verifyTotp({ code: value });
        if (result.error) {
          setCode('');
          fail(result.error);
          // Il passaggio precedente è scaduto: si riparte dalla password.
          if (result.error.code === 'INVALID_TWO_FACTOR_COOKIE') setStep('password');
        }
      } catch {
        fail(null);
      }
    });

  if (step === 'verify') {
    return (
      <Screen contentStyle={styles.content}>
        <Reveal key="verify" style={styles.step}>
          <Brand icon={MailIcon} title="Conferma la tua email">
            {codeSentTo(address)}
          </Brand>
          <EmailCodeForm
            email={address}
            confirm={verifyEmail}
            onBack={() => goTo('password')}
            backLabel="Torna all’accesso"
          />
        </Reveal>
      </Screen>
    );
  }

  if (step !== 'password') {
    const backup = step === 'backup';
    return (
      <Screen contentStyle={styles.content}>
        <Reveal key={step} style={styles.step}>
          <Brand icon={ShieldCheckIcon} title="Verifica in due passaggi">
            {backup
              ? 'Scrivi uno dei codici di riserva che hai messo da parte quando hai attivato la verifica. Ogni codice vale una volta sola.'
              : 'Apri l’app di autenticazione sul telefono e scrivi il codice di 6 cifre di Milo Salon.'}
          </Brand>
          <View style={styles.form}>
            {backup ? (
              <TextField
                key="backup"
                label="Codice di riserva"
                value={code}
                onChangeText={setCode}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
                autoFocus
                returnKeyType="go"
                onSubmitEditing={() => void submitCode(code)}
                testID="sign-in-backup-code"
              />
            ) : (
              <CodeField
                key="code"
                value={code}
                onChange={setCode}
                onComplete={(value) => void submitCode(value)}
                testID="sign-in-code"
              />
            )}
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button
              label="Conferma"
              loading={busy}
              disabled={backup ? code.trim().length === 0 : code.length !== CODE_LENGTH}
              onPress={() => void submitCode(code)}
              testID="sign-in-code-submit"
            />
            <Button
              label={backup ? 'Usa il codice dell’app' : 'Non ho il telefono: usa un codice di riserva'}
              variant="ghost"
              size="compact"
              onPress={() => goTo(backup ? 'code' : 'backup')}
              testID="sign-in-code-switch"
            />
            <Button
              label="Torna all’accesso"
              variant="ghost"
              size="compact"
              onPress={() => goTo('password')}
              testID="sign-in-code-back"
            />
          </View>
        </Reveal>
      </Screen>
    );
  }

  return (
    <Screen header={<ScreenHeader title="" />} contentStyle={styles.content}>
      <Brand icon={ScissorsIcon} title="Accedi">
        Entra con l’email e la password del tuo account.
      </Brand>

      <View style={styles.form}>
        {endedElsewhere ? (
          <Notice tone="warning" title="Questo dispositivo è stato scollegato">
            È successo da un altro dispositivo, oppure la password è cambiata. Per rientrare
            servono email e password.
          </Notice>
        ) : null}
        <EmailField
          value={email}
          onChangeText={setEmail}
          onSubmitEditing={() => passwordInput.current?.focus()}
          testID="sign-in-email"
        />
        <PasswordField
          ref={passwordInput}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={() => void submitPassword()}
          testID="sign-in-password"
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button
          label="Accedi"
          loading={busy}
          disabled={!canSubmit}
          onPress={() => void submitPassword()}
          testID="sign-in-submit"
        />
        <Button
          label="Password dimenticata"
          variant="ghost"
          size="compact"
          onPress={() =>
            router.push({ pathname: '/forgot-password', params: address ? { email: address } : {} })
          }
          testID="sign-in-forgot"
        />
        <Button
          label="Non hai un account? Registrati"
          variant="ghost"
          size="compact"
          onPress={() => router.replace('/sign-up')}
          testID="sign-in-sign-up"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    maxWidth: 440,
    paddingTop: spacing.lg,
    gap: spacing.xxl,
  },
  step: { gap: spacing.xxl },
  form: { gap: spacing.lg },
});
