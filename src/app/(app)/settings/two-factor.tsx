import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button, HoldButton } from '@/components/button';
import { Card } from '@/components/card';
import { Notice, useFeedback } from '@/components/feedback';
import { TextField } from '@/components/fields';
import { DownloadIcon, ShieldCheckIcon } from '@/components/icons';
import { Reveal } from '@/components/motion';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { authClient, changingSession } from '@/lib/auth-client';
import { describeAuthError, type AuthFailure } from '@/lib/errors';
import { shareText } from '@/lib/export';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';
import { colors, monoFont, radius, spacing } from '@/theme';

const CODE_LENGTH = 6;

type Stage =
  /** Si vede lo stato di adesso: attiva oppure no. */
  | { name: 'idle' }
  /** La chiave è stata creata: manca il primo codice per confermare. */
  | { name: 'confirm'; uri: string; codes: string[] }
  /** Codici di riserva appena creati: si vedono una volta sola. */
  | { name: 'codes'; codes: string[]; justEnabled: boolean };

/** La chiave dentro l'indirizzo `otpauth://`, a gruppi di quattro: così si copia a mano senza perdersi. */
function readableKey(uri: string): string {
  const secret = /[?&]secret=([^&]+)/.exec(uri)?.[1] ?? '';
  return (decodeURIComponent(secret).match(/.{1,4}/g) ?? []).join(' ');
}

export default function TwoFactorScreen() {
  const feedback = useFeedback();
  const session = authClient.useSession();
  const enabled = Boolean(session.data?.user.twoFactorEnabled);
  const [stage, setStage] = useState<Stage>({ name: 'idle' });
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, run] = useBusy();
  const [busyAction, setBusyAction] = useState<'enable' | 'codes' | 'disable' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = (failure: AuthFailure | null | undefined) => {
    haptics.error();
    setError(describeAuthError(failure));
  };

  /** Esegue una richiesta all'accesso: un solo tentativo alla volta, errori in italiano. */
  const attempt = (action: NonNullable<typeof busyAction>, request: () => Promise<void>) =>
    run(async () => {
      setBusyAction(action);
      setError(null);
      try {
        await request();
      } catch {
        fail(null);
      } finally {
        setBusyAction(null);
      }
    });

  const enable = () =>
    attempt('enable', async () => {
      const result = await authClient.twoFactor.enable({ password });
      if (result.error) return fail(result.error);
      // L'app usa solo i codici di un'app di autenticazione, mai quelli mandati per messaggio.
      if (!('totpURI' in result.data)) return fail(null);
      setPassword('');
      setStage({ name: 'confirm', uri: result.data.totpURI, codes: result.data.backupCodes });
    });

  const verify = (value: string) =>
    attempt('verify', async () => {
      if (stage.name !== 'confirm') return;
      // Attivando la verifica Better Auth sostituisce la sessione di questo dispositivo.
      const result = await changingSession(() => authClient.twoFactor.verifyTotp({ code: value }));
      if (result.error) {
        setCode('');
        return fail(result.error);
      }
      haptics.success();
      setCode('');
      setStage({ name: 'codes', codes: stage.codes, justEnabled: true });
    });

  const newCodes = () =>
    attempt('codes', async () => {
      const result = await authClient.twoFactor.generateBackupCodes({ password });
      if (result.error) return fail(result.error);
      setPassword('');
      setStage({ name: 'codes', codes: result.data.backupCodes, justEnabled: false });
    });

  const disable = () =>
    attempt('disable', async () => {
      const result = await changingSession(() => authClient.twoFactor.disable({ password }));
      if (result.error) return fail(result.error);
      feedback.toast('Verifica in due passaggi disattivata');
      goBack();
    });

  const header = <ScreenHeader title="Verifica in due passaggi" />;

  if (stage.name === 'codes') {
    return (
      <Screen
        header={header}
        footer={<Button label="Li ho messi da parte" onPress={goBack} testID="two-factor-done" />}>
        <Reveal style={styles.stack}>
          {stage.justEnabled ? (
            <Notice title="La verifica è attiva">
              Da adesso per entrare servono la password e il codice dell’app di autenticazione.
            </Notice>
          ) : null}
          <Section title="Codici di riserva">
            <AppText>
              Se perdi il telefono entri con uno di questi al posto del codice. Ognuno vale una volta
              sola.{stage.justEnabled ? '' : ' Quelli di prima non valgono più.'}
            </AppText>
            <Card style={styles.codes}>
              {stage.codes.map((backupCode) => (
                <AppText key={backupCode} selectable style={styles.code}>
                  {backupCode}
                </AppText>
              ))}
            </Card>
            <Notice tone="warning">
              Copiali adesso su carta o in un posto sicuro: l’app non li mostra una seconda volta.
            </Notice>
            <Button
              label={Platform.OS === 'web' ? 'Scarica i codici' : 'Salva o condividi i codici'}
              icon={DownloadIcon}
              variant="secondary"
              onPress={() =>
                void shareText(
                  'codici-di-riserva-milo-salon.txt',
                  'Codici di riserva di Milo Salon',
                  `Codici di riserva di Milo Salon. Ognuno vale una volta sola.\n\n${stage.codes.join('\n')}\n`,
                ).then((shared) => {
                  if (!shared) {
                    feedback.toast('Da questo dispositivo non si può salvare.', { tone: 'error' });
                  }
                })
              }
              testID="two-factor-share"
            />
          </Section>
        </Reveal>
      </Screen>
    );
  }

  if (stage.name === 'confirm') {
    const { uri } = stage;
    return (
      <Screen header={header}>
        <Reveal style={styles.stack}>
          <Section title="1. Aggiungi Milo Salon all’app di autenticazione">
            {Platform.OS === 'web' ? null : (
              <Button
                label="Apri l’app di autenticazione"
                variant="dark"
                onPress={() =>
                  void Linking.openURL(uri).catch(() =>
                    feedback.toast('Nessuna app di autenticazione trovata: usa la chiave qui sotto.', {
                      tone: 'error',
                    }),
                  )
                }
                testID="two-factor-open"
              />
            )}
            <AppText variant="small">
              {Platform.OS === 'web'
                ? 'Nell’app di autenticazione scegli di aggiungere un account a mano e scrivi questa chiave.'
                : 'Se non si apre nulla, nell’app di autenticazione aggiungi un account a mano con questa chiave.'}
            </AppText>
            <Card>
              <AppText selectable style={styles.key} testID="two-factor-key">
                {readableKey(uri)}
              </AppText>
            </Card>
          </Section>

          <Section title="2. Scrivi il codice che compare">
            <TextField
              accessibilityLabel="Codice di 6 cifre"
              placeholder="6 cifre"
              value={code}
              onChangeText={(text) => {
                const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
                setCode(digits);
                setError(null);
                // Scritta l'ultima cifra si prosegue da soli.
                if (digits.length === CODE_LENGTH) void verify(digits);
              }}
              inputMode="numeric"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={CODE_LENGTH}
              returnKeyType="go"
              onSubmitEditing={() => void verify(code)}
              testID="two-factor-code"
            />
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button
              label="Conferma"
              loading={busy && busyAction === 'verify'}
              disabled={code.length !== CODE_LENGTH}
              onPress={() => void verify(code)}
              testID="two-factor-verify"
            />
            <AppText variant="small" style={styles.center}>
              Finché non confermi, la verifica resta spenta.
            </AppText>
          </Section>
        </Reveal>
      </Screen>
    );
  }

  const passwordField = (
    <TextField
      label="Password"
      hint={enabled ? 'Serve per cambiare qualcosa qui sotto.' : undefined}
      value={password}
      onChangeText={(text) => {
        setPassword(text);
        setError(null);
      }}
      secureTextEntry
      autoCapitalize="none"
      autoComplete="current-password"
      autoCorrect={false}
      textContentType="password"
      returnKeyType={enabled ? 'done' : 'go'}
      onSubmitEditing={enabled ? undefined : () => void enable()}
      testID="two-factor-password"
    />
  );

  if (enabled) {
    return (
      <Screen header={header}>
        <Notice title="Attiva">
          Per entrare servono la password e il codice dell’app di autenticazione. Chi scopre solo la
          password resta fuori.
        </Notice>
        <View style={styles.form}>
          {passwordField}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button
            label="Crea nuovi codici di riserva"
            variant="secondary"
            disabled={password.length === 0}
            loading={busy && busyAction === 'codes'}
            onPress={() => void newCodes()}
            testID="two-factor-new-codes"
          />
          <HoldButton
            label="Disattiva la verifica"
            disabled={password.length === 0}
            loading={busy && busyAction === 'disable'}
            onConfirm={() => void disable()}
            testID="two-factor-disable"
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <View style={styles.intro}>
        <View style={styles.mark}>
          <ShieldCheckIcon color={colors.accent} size={28} strokeWidth={2} />
        </View>
        <AppText>
          Con la verifica attiva, per entrare servono la password e un codice di 6 cifre che cambia
          ogni mezzo minuto. Chi scopre solo la password resta fuori.
        </AppText>
        <AppText variant="small">
          Il codice lo dà un’app di autenticazione sul telefono: le Password dell’iPhone, Google
          Authenticator o un’altra a scelta.
        </AppText>
      </View>
      <View style={styles.form}>
        {passwordField}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button
          label="Attiva"
          disabled={password.length === 0}
          loading={busy && busyAction === 'enable'}
          onPress={() => void enable()}
          testID="two-factor-enable"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.xl },
  intro: { gap: spacing.md },
  mark: {
    width: 56,
    height: 56,
    borderRadius: radius.card,
    backgroundColor: colors.inkStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: { gap: spacing.lg },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: 0, rowGap: spacing.md },
  code: { width: '50%', textAlign: 'center', fontFamily: monoFont, color: colors.inkStrong },
  key: {
    textAlign: 'center',
    fontFamily: monoFont,
    fontSize: 18,
    lineHeight: 28,
    color: colors.inkStrong,
  },
  center: { textAlign: 'center' },
});
