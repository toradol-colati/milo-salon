import { useState } from 'react';

import { deleteAccount } from '@/lib/account';
import { describeAuthError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { useBusy } from '@/lib/hooks';

import { PasswordField } from './auth-form';
import { Button, HoldButton } from './button';
import { Notice, useFeedback } from './feedback';
import { TrashIcon } from './icons';
import { AppText } from './text';

/** Il cliente cancella il suo account: password, e poi tenere premuto. Non si torna indietro. */
export function DeleteAccount() {
  const feedback = useFeedback();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, run] = useBusy();
  const [error, setError] = useState<string | null>(null);

  const remove = () =>
    run(async () => {
      setError(null);
      const failure = await deleteAccount(password);
      if (failure) {
        haptics.error();
        setError(describeAuthError(failure));
      } else {
        feedback.toast('Account cancellato');
      }
    });

  if (!open) {
    return (
      <Button
        label="Cancella il mio account"
        icon={TrashIcon}
        variant="danger"
        onPress={() => setOpen(true)}
        testID="delete-account"
      />
    );
  }
  return (
    <>
      <AppText variant="small">
        Si cancellano per sempre profilo, storico e appuntamenti, anche quelli già presi: l’orario
        torna libero. Non si può tornare indietro.
      </AppText>
      <PasswordField
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setError(null);
        }}
        testID="delete-account-password"
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <HoldButton
        label="Cancella per sempre"
        icon={TrashIcon}
        disabled={password === ''}
        loading={busy}
        onConfirm={() => void remove()}
        testID="delete-account-confirm"
      />
      <Button label="Annulla" variant="ghost" onPress={() => setOpen(false)} />
    </>
  );
}
