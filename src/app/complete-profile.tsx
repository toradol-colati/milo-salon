import { useMutation } from 'convex/react';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/button';
import { DeleteAccount } from '@/components/delete-account';
import { Notice } from '@/components/feedback';
import { PhoneIcon } from '@/components/icons';
import { PrivacyCheck, ProfileFields } from '@/components/profile-fields';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { useCallShop } from '@/components/shop-card';
import { AppText } from '@/components/text';
import { signOut } from '@/lib/auth-client';
import { readPendingProfile } from '@/lib/booking-draft';
import { useMe, usePublicQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { isValidPhone, normalizePhone } from '@shared/phone';
import { PRIVACY_VERSION } from '@shared/privacy';

/**
 * L'account c'è, il profilo no: capita se ci si è registrati senza finire, o
 * se la scheda non è più in rubrica. Di norma questa schermata non si vede.
 */
export default function CompleteProfileScreen() {
  const me = useMe();
  const shop = usePublicQuery(api.booking.shop);
  const callShop = useCallShop();
  const enroll = useMutation(api.customer.enroll);
  const [pending] = useState(readPendingProfile);
  const [name, setName] = useState(pending?.name ?? me?.name ?? '');
  const [phone, setPhone] = useState(pending?.phone ?? '');
  const [privacyRead, setPrivacyRead] = useState(false);
  const [saving, run] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const save = () =>
    run(async () => {
      setFailure(null);
      try {
        await enroll({ name, phone, privacyVersion: PRIVACY_VERSION });
        // Il server ora riconosce un cliente: la navigazione cambia da sola.
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Completa il profilo" leading="none" />}
      contentStyle={styles.content}
      footer={
        <>
          {failure ? (
            <Notice
              tone="danger"
              actions={
                failure.code === 'CALL_SHOP' && shop?.phone ? (
                  <Button
                    label="Chiama il negozio"
                    icon={PhoneIcon}
                    variant="dark"
                    size="compact"
                    onPress={() => callShop(shop.phone)}
                  />
                ) : undefined
              }>
              {failure.message}
            </Notice>
          ) : null}
          <Button
            label="Continua"
            disabled={name.trim() === '' || !isValidPhone(normalizePhone(phone)) || !privacyRead}
            loading={saving}
            onPress={() => void save()}
            testID="profile-complete"
          />
        </>
      }>
      <AppText>Mancano solo questi dati per prenotare.</AppText>
      <ProfileFields name={name} phone={phone} onChangeName={setName} onChangePhone={setPhone} />
      <PrivacyCheck value={privacyRead} onChange={setPrivacyRead} />
      <Section title="Account" style={styles.account}>
        <AppText variant="small">{me?.email}</AppText>
        <Button label="Esci" variant="secondary" onPress={() => void signOut()} />
        <DeleteAccount />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg },
  account: { marginTop: spacing.xl },
});
