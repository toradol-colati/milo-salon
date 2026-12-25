import { useMutation } from 'convex/react';
import { useState } from 'react';

import { Button } from '@/components/button';
import { Notice, useFeedback } from '@/components/feedback';
import { FormSkeleton, TextField } from '@/components/fields';
import { goBack, Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import type { Settings } from '@/lib/types';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatPhone } from '@shared/phone';

export default function ShopScreen() {
  const settings = useSessionQuery(api.settings.get);
  if (settings === undefined) {
    return (
      <Screen header={<ScreenHeader title="Dati del negozio" />}>
        <FormSkeleton label="Carico i dati" />
      </Screen>
    );
  }
  return <ShopForm initial={settings} />;
}

function ShopForm({ initial }: { initial: Settings }) {
  const feedback = useFeedback();
  const updateSettings = useMutation(api.settings.update);
  const [shopName, setShopName] = useState(initial.shopName);
  const [address, setAddress] = useState(initial.address);
  const [phone, setPhone] = useState(initial.phone ? formatPhone(initial.phone) : '');
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const save = () =>
    runSave(async () => {
      setFailure(null);
      try {
        await updateSettings({ shopName, address, phone });
        feedback.toast('Dati salvati');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Dati del negozio" />}
      contentStyle={{ gap: spacing.lg }}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          <Button
            label="Salva"
            disabled={shopName.trim() === ''}
            loading={saving}
            onPress={() => void save()}
            testID="shop-save"
          />
        </>
      }>
      <AppText variant="small">
        Li vede chi apre l’app per prenotare, e stanno in fondo a ogni email.
      </AppText>
      <TextField
        label="Nome del negozio"
        value={shopName}
        onChangeText={setShopName}
        autoCapitalize="words"
        maxLength={60}
        testID="shop-name"
      />
      <TextField
        label="Indirizzo"
        hint="Via, numero e città."
        value={address}
        onChangeText={setAddress}
        autoCapitalize="words"
        maxLength={200}
        testID="shop-address"
      />
      <TextField
        label="Telefono"
        hint="Il numero che i clienti possono chiamare."
        value={phone}
        onChangeText={setPhone}
        inputMode="tel"
        keyboardType="phone-pad"
        testID="shop-phone"
      />
    </Screen>
  );
}
