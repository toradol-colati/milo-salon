import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { confirmEmailChange, normalizeEmail, requestEmailChange } from '@/lib/account';
import { useMe, usePublicQuery } from '@/lib/convex';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { isValidEmail } from '@shared/email';

import { codeSentTo, EmailCodeForm, EmailField, PasswordField } from './auth-form';
import { Button } from './button';
import { Notice, useFeedback } from './feedback';
import type { TextFieldRef } from './fields';
import { Reveal } from './motion';
import { goBack, Screen, ScreenHeader } from './screen';
import { AppText } from './text';

/** Cambio dell'email con cui si entra, uguale per chi lavora in negozio e per i clienti. */
export function EmailScreen() {
  const me = useMe();
  const feedback = useFeedback();
  const canEmail = usePublicQuery(api.booking.shop)?.canEmail;
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, run] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<TextFieldRef>(null);
  const newEmail = normalizeEmail(email);
  const canSubmit = isValidEmail(newEmail) && newEmail !== me?.email && password.length > 0;

  const request = () => requestEmailChange({ newEmail, password });
  const submit = () =>
    run(async () => {
      if (!canSubmit) return;
      setError(null);
      const failure = await request();
      if (failure) {
        haptics.error();
        setError(describeAuthError(failure));
      } else {
        setStep('code');
      }
    });

  const confirm = async (otp: string) => {
    const failure = await confirmEmailChange({ newEmail, otp });
    if (failure === null) {
      goBack();
      feedback.toast('Email cambiata');
    }
    return failure;
  };

  if (step === 'code') {
    return (
      <Screen header={<ScreenHeader title="Conferma l’email nuova" />}>
        <Reveal style={styles.content}>
          <AppText>{codeSentTo(newEmail)}</AppText>
          <EmailCodeForm
            email={newEmail}
            confirm={confirm}
            resend={request}
            onBack={() => setStep('form')}
          />
        </Reveal>
      </Screen>
    );
  }
  return (
    <Screen
      header={<ScreenHeader title="Cambia email" />}
      contentStyle={styles.content}
      footer={
        <>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button
            label="Mandami il codice"
            disabled={!canSubmit || canEmail === false}
            loading={busy}
            onPress={() => void submit()}
            testID="email-save"
          />
        </>
      }>
      {canEmail === false ? (
        <Notice tone="warning" title="Le email non sono ancora attive">
          Per cambiare indirizzo l’app deve mandarti un codice, e il servizio che spedisce le email
          va ancora collegato.
        </Notice>
      ) : null}
      <AppText>
        Adesso entri con {me?.email}. Mandiamo un codice all’indirizzo nuovo, per essere sicuri che
        sia tuo.
      </AppText>
      <EmailField
        label="Email nuova"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setError(null);
        }}
        onSubmitEditing={() => passwordInput.current?.focus()}
        testID="email-new"
      />
      <PasswordField
        ref={passwordInput}
        label="La tua password"
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setError(null);
        }}
        onSubmitEditing={() => void submit()}
        testID="email-password"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ content: { gap: spacing.lg } });
