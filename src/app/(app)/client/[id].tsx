import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, HoldButton, IconButton } from '@/components/button';
import { Badge, Card, CardList, ListRow } from '@/components/card';
import { clientArgs, ClientForm, type ClientDraft } from '@/components/client-form';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { SwitchRow } from '@/components/fields';
import {
  CalendarPlusIcon,
  DownloadIcon,
  MailIcon,
  MergeIcon,
  PencilIcon,
  PhoneIcon,
  TrashIcon,
  UsersIcon,
} from '@/components/icons';
import { Bone, Reveal, Skeleton } from '@/components/motion';
import { goBack, Screen, ScreenHeader, Section } from '@/components/screen';
import { AppText } from '@/components/text';
import { countAppointments, countNoShows, STATUS } from '@/lib/appointments';
import { callPhone } from '@/lib/call';
import { useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { fileSlug, shareText } from '@/lib/export';
import { useBusy } from '@/lib/hooks';
import { useNow } from '@/lib/now';
import { radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { TRASH_DAYS } from '@shared/defaults';
import { formatDateTime } from '@shared/format';
import { formatPhone } from '@shared/phone';
import { toShopTime } from '@shared/time';

export default function ClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const clientId = id as Id<'clients'>;
  const feedback = useFeedback();
  const currentYear = toShopTime(useNow()).year;
  const record = useSessionQuery(api.clients.get, { id: clientId });
  const updateClient = useMutation(api.clients.update);
  const removeClient = useMutation(api.clients.remove);
  const restoreClient = useMutation(api.trash.restore);
  const exportClient = useMutation(api.clients.exportData);
  const mergeClients = useMutation(api.clients.merge);
  const setBookingBlocked = useMutation(api.clients.setBookingBlocked);

  const [draft, setDraft] = useState<ClientDraft | null>(null);
  const [saving, runSave] = useBusy();
  const [removing, runRemove] = useBusy();
  const [exporting, runExport] = useBusy();
  const [merging, runMerge] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);

  if (record === undefined) {
    return (
      <Screen header={<ScreenHeader title="Cliente" />}>
        <ClientSkeleton />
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

  const { client, history, duplicates } = record;

  const save = () =>
    runSave(async () => {
      if (draft === null) return;
      setFailure(null);
      try {
        await updateClient({ id: clientId, ...clientArgs(draft) });
        setDraft(null);
        feedback.toast('Scheda aggiornata');
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  const remove = () =>
    runRemove(async () => {
      setFailure(null);
      try {
        const trashId = await removeClient({ id: clientId });
        goBack();
        feedback.toast(`${client.name} è nel cestino`, {
          action:
            trashId === null
              ? undefined
              : {
                  label: 'Annulla',
                  onPress: () => {
                    restoreClient({ id: trashId }).then(
                      () => feedback.toast(`${client.name} è di nuovo in rubrica`),
                      (error: unknown) =>
                        feedback.toast(reportError(error).message, { tone: 'error' }),
                    );
                  },
                },
        });
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  const merge = (from: Id<'clients'>) =>
    runMerge(async () => {
      setFailure(null);
      try {
        await mergeClients({ from, into: clientId });
        feedback.toast('Schede unite');
      } catch (error) {
        setFailure(reportError(error));
      }
    });

  const setAllowed = async (allowed: boolean) => {
    try {
      await setBookingBlocked({ id: clientId, blocked: !allowed });
    } catch (error) {
      feedback.toast(reportError(error).message, { tone: 'error' });
    }
  };

  const exportData = () =>
    runExport(async () => {
      setFailure(null);
      try {
        const data = await exportClient({ id: clientId });
        const shared = await shareText(
          `dati-${fileSlug(client.name)}.json`,
          `Dati di ${client.name}`,
          JSON.stringify(data, null, 2),
        );
        if (!shared) {
          feedback.toast('Da questo dispositivo non si può esportare.', { tone: 'error' });
        }
      } catch (error) {
        setFailure(reportError(error));
      }
    });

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
          hasAccount={client.hasAccount}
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
      contentStyle={styles.content}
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
      <Reveal style={styles.content}>
      {failure ? <Notice tone="danger">{failure.message}</Notice> : null}

      <CardList>
        {client.phone ? (
          <ListRow
            icon={PhoneIcon}
            title={formatPhone(client.phone)}
            subtitle="Tocca per chiamare"
            onPress={() =>
              void callPhone(client.phone).then((ok) => {
                if (!ok) {
                  feedback.toast('Da questo dispositivo non si può telefonare.', { tone: 'error' });
                }
              })}
            testID="client-call"
          />
        ) : (
          <ListRow icon={PhoneIcon} title="Senza telefono" subtitle="Aggiungilo con la matita in alto" />
        )}
        {client.email ? (
          <ListRow
            icon={MailIcon}
            title={client.email}
            subtitle={client.hasAccount ? 'Con questa email entra nell’app' : 'Email'}
          />
        ) : null}
      </CardList>

      {duplicates.map((other) => (
        <Notice
          key={other._id}
          tone="warning"
          title={`${other.name} ha lo stesso numero`}
          actions={
            client.hasAccount && other.hasAccount ? undefined : (
              <HoldButton
                label="Unisci le due schede"
                icon={MergeIcon}
                variant="dark"
                loading={merging}
                onConfirm={() => void merge(other._id)}
                testID="client-merge"
              />
            )
          }>
          {client.hasAccount && other.hasAccount
            ? 'Hanno tutti e due un account: sono due clienti diversi, oppure la stessa persona si è registrata due volte.'
            : 'Se è la stessa persona, uniscile: appuntamenti e note finiscono in questa scheda. Se non sei sicuro chiama il numero: chi si registra può averlo scritto sbagliato.'}
        </Notice>
      ))}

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

      {client.hasAccount ? (
        <Section title="Prenotazione dall’app">
          <Card>
            <SwitchRow
              label="Può prenotare da solo"
              detail="Spento, deve chiamarti. Gli appuntamenti già presi restano."
              value={!client.bookingBlocked}
              onChange={(allowed) => void setAllowed(allowed)}
            />
          </Card>
        </Section>
      ) : null}

      <Section title="Dati del cliente">
        <CardList>
          <ListRow
            icon={DownloadIcon}
            title="Esporta i dati"
            subtitle="Tutto quello che l’app conserva su di lui, da consegnargli se lo chiede"
            right={exporting ? <View /> : undefined}
            onPress={() => void exportData()}
            testID="client-export"
          />
        </CardList>
        <HoldButton
          label="Elimina cliente"
          icon={TrashIcon}
          loading={removing}
          onConfirm={() => void remove()}
          testID="client-remove"
        />
        <AppText variant="small" style={styles.center}>
          {`La scheda va nel cestino con ${history.length === 1 ? 'il suo appuntamento' : 'i suoi appuntamenti'}: per ${TRASH_DAYS} giorni si può riprendere dalle Impostazioni.${client.hasAccount ? ' Intanto non può prenotare; dopo si cancella anche il suo account.' : ''}`}
        </AppText>
      </Section>
      </Reveal>
    </Screen>
  );
}

/** La scheda mentre arriva: stesse forme, senza contenuto. */
function ClientSkeleton() {
  return (
    <Skeleton label="Carico la scheda" style={styles.content}>
      <Bone height={62} round={radius.card} />
      <Bone height={52} round={radius.pill} />
      <View style={styles.skeletonHistory}>
        <Bone width={90} height={12} />
        <Bone height={62 * 4} round={radius.card} />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  content: { gap: spacing.xl },
  summary: { flexDirection: 'row', gap: spacing.sm },
  center: { textAlign: 'center' },
  skeletonHistory: { gap: spacing.md, marginTop: spacing.sm },
});
