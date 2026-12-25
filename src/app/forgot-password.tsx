import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Brand,
  codeSentTo,
  EmailCodeForm,
  EmailField,
  PasswordField,
} from '@/components/auth-form';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import type { TextFieldRef } from '@/components/fields';
import { KeyRoundIcon, MailIcon } from '@/components/icons';
import { Reveal } from '@/components/motion';
import { Screen, ScreenHeader } from '@/components/screen';
import { confirmCode, normalizeEmail, requestCode, signIn } from '@/lib/account';
import { usePublicQuery } from '@/lib/convex';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { MIN_PASSWORD_LENGTH } from '@shared/defaults';

/** Si scrivono email e password nuova, poi il codice arrivato per email conferma entrambe. */
export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const shop = usePublicQuery(api.booking.shop);
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, run] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<TextFieldRef>(null);
  const address = normalizeEmail(email);
  const canSubmit = address.length > 0 && password.length >= MIN_PASSWORD_LENGTH;

  const submit = () =>
    run(async () => {
      if (!canSubmit) return;
      setError(null);
      const failure = await requestCode(address);
      if (failure) {
        haptics.error();
        setError(describeAuthError(failure));
      } else {
        setStep('code');
      }
    });

  const confirm = async (otp: string) => {
    const refused = await confirmCode({ email: address, otp, password });
    if (refused) {
      // La password non va bene: si corregge sulla prima schermata, il codice resta valido.
      if (refused.code === 'PASSWORD_REFUSED') {
        setStep('form');
        setError(describeAuthError(refused));
      }
      return refused;
    }
    const { failure, next } = await signIn(address, password);
    if (next === 'second-step') {
      router.replace({ pathname: '/sign-in', params: { step: 'code' } });
    }
    return failure;
  };

  return (
    <Screen header={<ScreenHeader title="" />} contentStyle={styles.content}>
      {step === 'code' ? (
        <Reveal key="code" style={styles.step}>
          <Brand icon={MailIcon} title="Controlla la posta">
            {codeSentTo(address)}
          </Brand>
          <EmailCodeForm email={address} confirm={confirm} onBack={() => setStep('form')} />
        </Reveal>
      ) : (
        <>
          <Brand icon={KeyRoundIcon} title="Password dimenticata">
            Scegline una nuova. Ti mandiamo un codice per email per essere sicuri che sia tu.
          </Brand>
          <View style={styles.form}>
            {shop?.canEmail === false ? (
              <Notice tone="warning" title="Le email non sono ancora attive">
                Per ora la password la può cambiare solo chi gestisce l’app.
              </Notice>
            ) : null}
            <EmailField
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => passwordInput.current?.focus()}
              testID="forgot-email"
            />
            <PasswordField
              ref={passwordInput}
              fresh
              label="Password nuova"
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={() => void submit()}
              testID="forgot-password"
            />
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button
              label="Mandami il codice"
              loading={busy}
              disabled={!canSubmit || shop?.canEmail === false}
              onPress={() => void submit()}
              testID="forgot-submit"
            />
          </View>
        </>
      )}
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
