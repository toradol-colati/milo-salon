import { useMutation } from 'convex/react';
import { useState } from 'react';

import { Button } from '@/components/button';
import { clientArgs, ClientForm, EMPTY_CLIENT } from '@/components/client-form';
import { Notice, useFeedback } from '@/components/feedback';
import { goBack, Screen, ScreenHeader } from '@/components/screen';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { api } from '@convex/_generated/api';

export default function NewClientScreen() {
  const feedback = useFeedback();
  const createClient = useMutation(api.clients.create);
  const [draft, setDraft] = useState(EMPTY_CLIENT);
  const [saving, runSave] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  const save = () =>
    runSave(async () => {
      setFailure(null);
      try {
        await createClient(clientArgs(draft));
        feedback.toast('Cliente aggiunto');
        goBack();
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Nuovo cliente" leading="close" />}
      contentStyle={{ gap: 16 }}
      footer={
        <>
          {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
          <Button
            label="Aggiungi cliente"
            disabled={draft.name.trim() === ''}
            loading={saving}
            onPress={() => void save()}
            testID="client-save"
          />
        </>
      }>
      <ClientForm
        value={draft}
        onChange={(next) => {
          setDraft(next);
          setFailure(null);
        }}
      />
    </Screen>
  );
}
