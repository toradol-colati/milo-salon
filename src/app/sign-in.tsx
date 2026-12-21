import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Notice } from '@/components/feedback';
import { TextField, type TextFieldRef } from '@/components/fields';
import { EyeIcon, EyeOffIcon, ScissorsIcon } from '@/components/icons';
import { Screen } from '@/components/screen';
import { AppText } from '@/components/text';
import { authClient } from '@/lib/auth-client';
import { colors, radius, spacing } from '@/theme';

function messageFor(status: number | undefined): string {
  if (status === 429) return 'Troppi tentativi. Aspetta qualche secondo e riprova.';
  if (status === 401 || status === 400 || status === 403) return 'Email o password non corretti.';
  return 'Non riesco a raggiungere il server. Controlla la connessione e riprova.';
}

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<TextFieldRef>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0;

  async function submit() {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await authClient.signIn.email({ email: email.trim().toLowerCase(), password });
      if (result.error) {
        setError(messageFor(result.error.status));
      }
      // Se l'accesso riesce non c'è altro da fare: la navigazione passa da sola all'agenda.
    } catch {
      setError(messageFor(undefined));
    } finally {
      setSubmitting(false);
    }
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
          onSubmitEditing={() => void submit()}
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
          loading={submitting}
          disabled={!canSubmit}
          onPress={() => void submit()}
          testID="sign-in-submit"
        />
      </View>

      <AppText variant="small" style={styles.footnote}>
        L’account lo crea chi gestisce l’app. Password dimenticata? Chiedi a lui di cambiartela.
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
  brand: { alignItems: 'center', gap: spacing.xs },
  mark: {
    width: 68,
    height: 68,
    borderRadius: radius.md + 6,
    backgroundColor: colors.inkStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  form: { gap: spacing.lg },
  eye: { marginRight: -spacing.md },
  footnote: { textAlign: 'center' },
});
