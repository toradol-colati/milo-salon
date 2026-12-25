/** I pezzi comuni delle schermate di accesso: registrazione, password dimenticata, cambio di email. */
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { requestCode } from '@/lib/account';
import { describeAuthError, type AuthFailure } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { colors, radius, spacing } from '@/theme';
import { MIN_PASSWORD_LENGTH } from '@shared/defaults';

import { Button, IconButton } from './button';
import { Notice } from './feedback';
import { TextField, type TextFieldRef } from './fields';
import { EyeIcon, EyeOffIcon, type IconComponent } from './icons';
import { AppText } from './text';

export const CODE_LENGTH = 6;

/** Prima di poterne chiedere un altro: il tempo che un'email arrivi. */
const RESEND_AFTER_SECONDS = 30;

type FieldProps = {
  ref?: Ref<TextFieldRef>;
  label?: string;
  hint?: string;
  value: string;
  onChangeText: (text: string) => void;
  onSubmitEditing?: () => void;
  testID?: string;
};

/** L'insegna in cima alle schermate senza intestazione: icona, titolo, una riga di spiegazione. */
export function Brand({
  icon: Icon,
  title,
  children,
}: {
  icon: IconComponent;
  title: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.brand}>
      <View style={styles.mark}>
        <Icon color={colors.accent} size={30} strokeWidth={2} />
      </View>
      <AppText accessibilityRole="header" variant="title" style={styles.center}>
        {title}
      </AppText>
      {children ? (
        <AppText color={colors.muted} style={styles.center}>
          {children}
        </AppText>
      ) : null}
    </View>
  );
}

export function EmailField({ label = 'Email', ...props }: FieldProps) {
  return (
    <TextField
      label={label}
      autoCapitalize="none"
      autoComplete="email"
      autoCorrect={false}
      inputMode="email"
      keyboardType="email-address"
      textContentType="username"
      returnKeyType="next"
      submitBehavior="submit"
      maxLength={120}
      {...props}
    />
  );
}

/** `fresh` per una password che si sta scegliendo adesso: il telefono ne propone una sicura. */
export function PasswordField({
  label = 'Password',
  fresh = false,
  hint = fresh
    ? `Almeno ${MIN_PASSWORD_LENGTH} caratteri. Tre o quattro parole di fila si ricordano meglio di una sigla.`
    : undefined,
  ...props
}: FieldProps & { fresh?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      label={label}
      hint={hint}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoComplete={fresh ? 'new-password' : 'current-password'}
      autoCorrect={false}
      textContentType={fresh ? 'newPassword' : 'password'}
      returnKeyType="go"
      maxLength={128}
      right={
        <IconButton
          icon={visible ? EyeOffIcon : EyeIcon}
          label={visible ? 'Nascondi la password' : 'Mostra la password'}
          color={colors.muted}
          onPress={() => setVisible((shown) => !shown)}
          style={styles.eye}
        />
      }
      {...props}
    />
  );
}

/** Le sei cifre di un codice: scritta l'ultima, si prosegue da soli. */
export function CodeField({
  value,
  onChange,
  onComplete,
  testID,
}: {
  value: string;
  onChange: (code: string) => void;
  onComplete: (code: string) => void;
  testID: string;
}) {
  return (
    <TextField
      label="Codice"
      value={value}
      onChangeText={(text) => {
        const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
        onChange(digits);
        if (digits.length === CODE_LENGTH && digits !== value) onComplete(digits);
      }}
      inputMode="numeric"
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      autoFocus
      maxLength={CODE_LENGTH}
      returnKeyType="go"
      onSubmitEditing={() => {
        if (value.length === CODE_LENGTH) onComplete(value);
      }}
      testID={testID}
    />
  );
}

/**
 * Il passo del codice ricevuto per email. `confirm` prova il codice e
 * restituisce l'errore, oppure `null` se è andata bene.
 */
export function EmailCodeForm({
  email,
  confirm,
  resend = () => requestCode(email),
  onBack,
  backLabel = 'Cambia email',
}: {
  email: string;
  confirm: (code: string) => Promise<AuthFailure | null>;
  resend?: () => Promise<AuthFailure | null>;
  onBack: () => void;
  backLabel?: string;
}) {
  const [code, setCode] = useState('');
  const [busy, run] = useBusy();
  const [sending, runSend] = useBusy();
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER_SECONDS);

  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const fail = (failure: AuthFailure) => {
    haptics.error();
    setCode('');
    setError(describeAuthError(failure));
  };

  const submit = (value: string) =>
    run(async () => {
      setError(null);
      const failure = await confirm(value);
      if (failure !== null) fail(failure);
    });

  const sendAgain = () =>
    runSend(async () => {
      setError(null);
      const failure = await resend();
      if (failure !== null) fail(failure);
      else setWait(RESEND_AFTER_SECONDS);
    });

  return (
    <View style={styles.form}>
      <CodeField
        value={code}
        onChange={setCode}
        onComplete={(value) => void submit(value)}
        testID="email-code"
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Conferma"
        loading={busy}
        disabled={code.length !== CODE_LENGTH}
        onPress={() => void submit(code)}
        testID="email-code-submit"
      />
      <Button
        label={wait > 0 ? `Non è arrivato? Riprova tra ${wait} s` : 'Mandami un altro codice'}
        variant="ghost"
        size="compact"
        disabled={wait > 0}
        loading={sending}
        onPress={() => void sendAgain()}
        testID="email-code-resend"
      />
      <Button label={backLabel} variant="ghost" size="compact" onPress={onBack} />
    </View>
  );
}

/** Cosa scrivere sopra il codice. Non dice se l'indirizzo è registrato. */
export function codeSentTo(email: string): string {
  return `Abbiamo mandato un codice di ${CODE_LENGTH} cifre a ${email}. Vale 10 minuti. Se non lo vedi, guarda nello spam.`;
}

const styles = StyleSheet.create({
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
  center: { textAlign: 'center' },
  form: { gap: spacing.lg },
  eye: { marginRight: -spacing.md },
});
