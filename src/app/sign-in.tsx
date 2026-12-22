import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Notice } from '@/components/feedback';
import { TextField, type TextFieldRef } from '@/components/fields';
import { EyeIcon, EyeOffIcon, ScissorsIcon, ShieldCheckIcon } from '@/components/icons';
import { Reveal } from '@/components/motion';
import { Screen } from '@/components/screen';
import { AppText } from '@/components/text';
import { authClient, useEndedElsewhere } from '@/lib/auth-client';
import { describeAuthError, type AuthFailure } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { colors, radius, spacing } from '@/theme';

const CODE_LENGTH = 6;

/** Primo passo: email e password. Secondo, solo se attivato: il codice dell'app di autenticazione. */
type Step = 'password' | 'code' | 'backup';

export default function SignInScreen() {
  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [busy, run] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<TextFieldRef>(null);
  const endedElsewhere = useEndedElsewhere();

  const fail = (failure: AuthFailure | null | undefined) => {
    haptics.error();
    setError(describeAuthError(failure));
  };

  const goTo = (next: Step) => {
    setStep(next);
    setCode('');
    setError(null);
  };

  const canSubmit = email.trim().length > 0 && password.length > 0;

  const submitPassword = () =>
    run(async () => {
      if (!canSubmit) return;
      setError(null);
      try {
        const result = await authClient.signIn.email({ email: email.trim().toLowerCase(), password });
        if (result.error) {
          fail(result.error);
        } else if ((result.data as { twoFactorRedirect?: boolean }).twoFactorRedirect) {
          goTo('code');
        }
        // Se l'accesso riesce non c'è altro da fare: la navigazione passa da sola all'agenda.
      } catch {
        fail(null);
      }
    });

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

  if (step !== 'password') {
    const backup = step === 'backup';
    return (
      <Screen contentStyle={styles.content}>
        <Reveal key={step} style={styles.step}>
          <View style={styles.brand}>
            <View style={styles.mark}>
              <ShieldCheckIcon color={colors.accent} size={30} strokeWidth={2} />
            </View>
            <AppText accessibilityRole="header" variant="title" style={styles.center}>
              Verifica in due passaggi
            </AppText>
            <AppText color={colors.muted} style={styles.center}>
              {backup
                ? 'Scrivi uno dei codici di riserva che hai messo da parte quando hai attivato la verifica. Ogni codice vale una volta sola.'
                : 'Apri l’app di autenticazione sul telefono e scrivi il codice di 6 cifre di Milo Salon.'}
            </AppText>
          </View>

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
              <TextField
                key="code"
                label="Codice"
                value={code}
                onChangeText={(text) => {
                  const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
                  setCode(digits);
                  // Scritta l'ultima cifra si prosegue da soli.
                  if (digits.length === CODE_LENGTH) void submitCode(digits);
                }}
                inputMode="numeric"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                autoFocus
                maxLength={CODE_LENGTH}
                returnKeyType="go"
                onSubmitEditing={() => void submitCode(code)}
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
    <Screen contentStyle={styles.content}>
      <View style={styles.brand}>
        <View style={styles.mark}>
          <ScissorsIcon color={colors.accent} size={30} strokeWidth={2} />
        </View>
        <AppText accessibilityRole="header" variant="title">
          Milo Salon
        </AppText>
        <AppText color={colors.muted}>L’agenda del negozio</AppText>
      </View>

      <View style={styles.form}>
        {endedElsewhere ? (
          <Notice tone="warning" title="Questo dispositivo è stato scollegato">
            È successo da un altro dispositivo, oppure la password è cambiata. Per rientrare
            servono email e password.
          </Notice>
        ) : null}
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          inputMode="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordInput.current?.focus()}
          testID="sign-in-email"
        />
        <TextField
          ref={passwordInput}
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="current-password"
          autoCorrect={false}
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void submitPassword()}
          testID="sign-in-password"
          right={
            <IconButton
              icon={showPassword ? EyeOffIcon : EyeIcon}
              label={showPassword ? 'Nascondi la password' : 'Mostra la password'}
              color={colors.muted}
              onPress={() => setShowPassword((shown) => !shown)}
              style={styles.eye}
            />
          }
        />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button
          label="Accedi"
          loading={busy}
          disabled={!canSubmit}
          onPress={() => void submitPassword()}
          testID="sign-in-submit"
        />
      </View>

      <AppText variant="small" style={styles.center}>
        L’account lo crea chi gestisce l’app. Se hai dimenticato la password, o hai perso il
        telefono con i codici, può rimetterti dentro lui.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    maxWidth: 440,
    paddingTop: spacing.xxl,
    gap: spacing.xxl,
  },
  step: { gap: spacing.xxl },
  brand: { alignItems: 'center', gap: spacing.xs },
  mark: {
    width: 68,
    height: 68,
    borderRadius: radius.card,
    backgroundColor: colors.inkStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  form: { gap: spacing.lg },
  eye: { marginRight: -spacing.md },
  center: { textAlign: 'center' },
});
