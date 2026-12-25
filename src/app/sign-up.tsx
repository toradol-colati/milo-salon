import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Brand,
  codeSentTo,
  EmailCodeForm,
  EmailField,
  PasswordField,
} from '@/components/auth-form';
import { Button } from '@/components/button';
import { EmptyState, Notice } from '@/components/feedback';
import { FormSkeleton } from '@/components/fields';
import { CalendarOffIcon, MailIcon, PhoneIcon } from '@/components/icons';
import { Reveal } from '@/components/motion';
import { PrivacyCheck, ProfileFields } from '@/components/profile-fields';
import { Screen, ScreenHeader } from '@/components/screen';
import { useCallShop } from '@/components/shop-card';
import { confirmCode, normalizeEmail, signIn, signUp } from '@/lib/account';
import { savePendingProfile } from '@/lib/booking-draft';
import { usePublicQuery } from '@/lib/convex';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { MIN_PASSWORD_LENGTH } from '@shared/defaults';
import { isValidEmail } from '@shared/email';
import { isValidPhone, normalizePhone } from '@shared/phone';
import { PRIVACY_VERSION } from '@shared/privacy';

export default function SignUpScreen() {
  const shop = usePublicQuery(api.booking.shop);
  const callShop = useCallShop();
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [privacyRead, setPrivacyRead] = useState(false);
  const [busy, run] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const address = normalizeEmail(email);
  const canSubmit =
    name.trim() !== '' &&
    isValidPhone(normalizePhone(phone)) &&
    isValidEmail(address) &&
    password.length >= MIN_PASSWORD_LENGTH &&
    privacyRead;

  const submit = () =>
    run(async () => {
      if (!canSubmit) return;
      setError(null);
      const failure = await signUp({ name: name.trim(), email: address, password });
      if (failure) {
        haptics.error();
        setError(describeAuthError(failure));
      } else {
        setStep('code');
      }
    });

  const confirm = async (otp: string) => {
    const refused = await confirmCode({ email: address, otp, password });
    if (refused) return refused;
    // Il profilo si completa da solo appena la sessione è aperta (src/app/_layout.tsx).
    savePendingProfile({ name: name.trim(), phone, privacyVersion: PRIVACY_VERSION });
    const { failure, next } = await signIn(address, password);
    if (next === 'second-step') {
      router.replace({ pathname: '/sign-in', params: { step: 'code' } });
    }
    return failure;
  };

  const header = <ScreenHeader title="Crea il tuo account" />;

  if (shop === undefined) {
    return (
      <Screen header={header}>
        <FormSkeleton fields={4} label="Preparo il modulo" />
      </Screen>
    );
  }
  if (!shop.open) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={CalendarOffIcon}
          title="Le prenotazioni dall’app sono chiuse"
          message="Per ora l’appuntamento si prende al telefono."
          action={
            shop.phone ? (
              <Button label="Chiama il negozio" icon={PhoneIcon} onPress={() => callShop(shop.phone)} />
            ) : undefined
          }
        />
      </Screen>
    );
  }
  if (step === 'code') {
    return (
      <Screen contentStyle={styles.centered}>
        <Reveal key="code" style={styles.step}>
          <Brand icon={MailIcon} title="Controlla la posta">
            {codeSentTo(address)}
          </Brand>
          <EmailCodeForm email={address} confirm={confirm} onBack={() => setStep('form')} />
        </Reveal>
      </Screen>
    );
  }
  return (
    <Screen
      header={header}
      contentStyle={styles.form}
      footer={
        <>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button
            label="Registrati"
            loading={busy}
            disabled={!canSubmit}
            onPress={() => void submit()}
            testID="sign-up-submit"
          />
        </>
      }>
      <ProfileFields name={name} phone={phone} onChangeName={setName} onChangePhone={setPhone} />
      <EmailField value={email} onChangeText={setEmail} testID="sign-up-email" />
      <PasswordField fresh value={password} onChangeText={setPassword} testID="sign-up-password" />
      <PrivacyCheck value={privacyRead} onChange={setPrivacyRead} />
      <View>
        <Button
          label="Hai già un account? Accedi"
          variant="ghost"
          size="compact"
          onPress={() => router.replace('/sign-in')}
          testID="sign-up-sign-in"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  centered: { flexGrow: 1, justifyContent: 'center', maxWidth: 440, paddingTop: spacing.xxl },
  step: { gap: spacing.xxl },
});
