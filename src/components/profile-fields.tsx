import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme';

import { Button } from './button';
import { SwitchRow, TextField } from './fields';

/** Nome e telefono di un cliente: li chiede la registrazione e li cambia il profilo. */
export function ProfileFields({
  name,
  phone,
  onChangeName,
  onChangePhone,
}: {
  name: string;
  phone: string;
  onChangeName: (name: string) => void;
  onChangePhone: (phone: string) => void;
}) {
  return (
    <>
      <TextField
        label="Nome e cognome"
        value={name}
        onChangeText={onChangeName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={60}
        testID="profile-name"
      />
      <TextField
        label="Telefono"
        hint="Serve al negozio per avvisarti se c’è un problema con l’appuntamento."
        value={phone}
        onChangeText={onChangePhone}
        inputMode="tel"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        testID="profile-phone"
      />
    </>
  );
}

/** La conferma di aver letto l'informativa: senza, non ci si registra. */
export function PrivacyCheck({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.check} testID="privacy-check">
      <SwitchRow
        label="Ho letto l’informativa sulla privacy e ho almeno 14 anni"
        value={value}
        onChange={onChange}
      />
      <Button
        label="Leggi l’informativa"
        variant="ghost"
        size="compact"
        onPress={() => router.push('/privacy')}
        style={styles.link}
        testID="open-privacy"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  check: { gap: spacing.xs },
  link: { alignSelf: 'flex-start', marginLeft: -spacing.lg },
});
