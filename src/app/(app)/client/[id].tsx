import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Badge, Card, CardList, ListRow } from '@/components/card';
import { clientArgs, ClientForm, type ClientDraft } from '@/components/client-form';
import { EmptyState, Loading, Notice, useFeedback } from '@/components/feedback';
import { CalendarPlusIcon, PencilIcon, PhoneIcon, UsersIcon } from '@/components/icons';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { countAppointments, countNoShows, STATUS } from '@/lib/appointments';
import { callPhone } from '@/lib/call';
import { useStaffQuery } from '@/lib/convex';
import { describeError, type Failure } from '@/lib/errors';
import { useNow } from '@/lib/now';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatDateTime } from '@shared/format';
import { formatPhone } from '@shared/phone';
import { toShopTime } from '@shared/time';

export default function ClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const clientId = id as Id<'clients'>;
  const feedback = useFeedback();
  const currentYear = toShopTime(useNow()).year;
  const record = useStaffQuery(api.clients.get, { id: clientId });
  const updateClient = useMutation(api.clients.update);
  const removeClient = useMutation(api.clients.remove);

  const [draft, setDraft] = useState<ClientDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  if (record === undefined) {
    return (
      <Screen header={<ScreenHeader title="Cliente" />} scroll={false}>
        <Loading />
      </Screen>
    );
  }
  if (record === null) {
    return (
      <Screen header={<ScreenHeader title="Cliente" />}>
        <EmptyState
          icon={UsersIcon}
          title="Cliente non trovato"
          message="La scheda potrebbe essere stata cancellata."
          action={<Button label="Torna indietro" variant="secondary" onPress={goBack} />}
        />
      </Screen>
    );
  }

  const { client, history } = record;

  async function save() {
    if (draft === null) return;
    setSaving(true);
    setFailure(null);
    try {
      await updateClient({ id: clientId, ...clientArgs(draft) });
      setDraft(null);
      feedback.toast('Scheda aggiornata');
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    const confirmed = await feedback.confirm({
      title: `Eliminare ${client.name}?`,
      message:
        history.length > 0
          ? `Si cancellano la scheda e ${history.length === 1 ? 'il suo appuntamento' : `i suoi ${history.length} appuntamenti`}, passati e futuri. Non si può annullare.`
          : 'La scheda viene cancellata. Non si può annullare.',
      confirmLabel: 'Elimina',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await removeClient({ id: clientId });
      feedback.toast('Cliente eliminato');
      goBack();
    } catch (error) {
      setFailure(describeError(error));
    }
  }

  if (draft !== null) {
    return (
      <Screen
        header={<ScreenHeader title="Modifica cliente" />}
        contentStyle={styles.form}
        footer={
          <>
            {failure ? <Notice tone="danger">{failure.message}</Notice> : null}
            <Button
              label="Salva"
              disabled={draft.name.trim() === ''}
              loading={saving}
              onPress={() => void save()}
              testID="client-save"
            />
            <Button
              label="Annulla"
              variant="ghost"
              onPress={() => {
                setDraft(null);
                setFailure(null);
              }}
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

  return (
    <Screen
      header={
        <ScreenHeader
          title={client.name}
          right={
            <IconButton
              icon={PencilIcon}
              label="Modifica la scheda"
              onPress={() =>
                setDraft({
                  name: client.name,
                  phone: client.phone ? formatPhone(client.phone) : '',
                  email: client.email ?? '',
                  notes: client.notes ?? '',
                })
              }
              testID="client-edit"
            />
          }
        />
      }>
      {failure ? <Notice tone="danger">{failure.message}</Notice> : null}

      <CardList>
        {client.phone ? (
          <ListRow
            icon={PhoneIcon}
            title={formatPhone(client.phone)}
            subtitle="Tocca per chiamare"
            onPress={() =>
              void callPhone(client.phone).then((ok) => {
                if (!ok) feedback.toast('Da questo dispositivo non si può telefonare.');
              })}
            testID="client-call"
          />
        ) : (
          <ListRow icon={PhoneIcon} title="Senza telefono" subtitle="Aggiungilo con la matita in alto" />
        )}
        {client.email ? <ListRow title={client.email} subtitle="Email" /> : null}
      </CardList>

      {client.notes ? (
        <Section title="Note">
          <Card>
            <AppText>{client.notes}</AppText>
          </Card>
        </Section>
      ) : null}

      <Button
        label="Nuovo appuntamento"
        icon={CalendarPlusIcon}
        onPress={() => router.push({ pathname: '/appointment/new', params: { clientId } })}
        testID="client-book"
      />

      <Section title="Storico">
        <View style={styles.summary}>
          <Badge label={countAppointments(history.length)} />
          {client.noShowCount > 0 ? (
            <Badge label={countNoShows(client.noShowCount)} tone="danger" />
          ) : null}
        </View>
        {history.length === 0 ? (
          <AppText variant="small">Ancora nessun appuntamento.</AppText>
        ) : (
          <CardList>
            {history.map((appointment) => (
              <ListRow
                key={appointment._id}
                title={formatDateTime(appointment.start, currentYear)}
                subtitle={appointment.serviceName}
                right={
                  <Badge
                    label={STATUS[appointment.status].label}
                    tone={STATUS[appointment.status].tone}
                  />
                }
                onPress={() =>
                  router.push({ pathname: '/appointment/[id]', params: { id: appointment._id } })
                }
              />
            ))}
          </CardList>
        )}
        {history.length === 50 ? (
          <AppText variant="small">Sono mostrati i 50 appuntamenti più recenti.</AppText>
        ) : null}
      </Section>

      <Button
        label="Elimina cliente"
        variant="danger"
        onPress={() => void remove()}
        testID="client-remove"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  summary: { flexDirection: 'row', gap: spacing.sm },
});
