import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { describeContact } from '@/lib/appointments';
import { useSessionQuery } from '@/lib/convex';
import { useDebounced } from '@/lib/hooks';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatPhone } from '@shared/phone';

import { Button } from './button';
import { Badge, Card, CardList, ListRow } from './card';
import { TextField } from './fields';
import { SearchIcon, UserPlusIcon } from './icons';
import { AppText } from './text';

export type SelectedClient =
  | { kind: 'existing'; id: Id<'clients'>; name: string; phone: string; hasAccount: boolean }
  | { kind: 'new'; name: string; phone: string };

type Props = {
  value: SelectedClient | null;
  onChange: (client: SelectedClient | null) => void;
};

const VISIBLE_RESULTS = 6;

/** Scelta del cliente: si cerca in rubrica oppure si scrive un nome nuovo, senza cambiare schermata. */
export function ClientPicker({ value, onChange }: Props) {
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 200);
  const results = useSessionQuery(api.clients.suggest, value === null ? { search } : 'skip');

  if (value?.kind === 'existing') {
    return (
      <Card style={styles.selected}>
        <View style={styles.selectedText}>
          <AppText variant="bodyStrong">{value.name}</AppText>
          <AppText variant="small">
            {value.phone ? formatPhone(value.phone) : 'Senza telefono'}
          </AppText>
          {value.hasAccount ? (
            <AppText variant="small">Ha un account: vedrà l’appuntamento nell’app.</AppText>
          ) : null}
        </View>
        <Button label="Cambia" variant="ghost" size="compact" onPress={() => onChange(null)} />
      </Card>
    );
  }

  if (value?.kind === 'new') {
    return (
      <Card>
        <View style={styles.newHeader}>
          <Badge label="Nuovo cliente" tone="accent" />
          <Button label="Cambia" variant="ghost" size="compact" onPress={() => onChange(null)} />
        </View>
        <TextField
          label="Nome"
          value={value.name}
          onChangeText={(name) => onChange({ ...value, name })}
          autoCapitalize="words"
          autoComplete="off"
          testID="new-client-name"
        />
        <TextField
          label="Telefono"
          hint="Facoltativo. Serve per chiamarlo con un tocco e per ritrovarlo."
          value={value.phone}
          onChangeText={(phone) => onChange({ ...value, phone })}
          inputMode="tel"
          keyboardType="phone-pad"
          autoComplete="off"
          testID="new-client-phone"
        />
      </Card>
    );
  }

  const looksLikePhone = /^[\d\s+]+$/.test(text.trim());
  return (
    <View style={styles.container}>
      <TextField
        placeholder="Cerca per nome o telefono"
        accessibilityLabel="Cerca un cliente"
        icon={SearchIcon}
        value={text}
        onChangeText={setText}
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="search"
        testID="client-search"
      />
      {results === undefined ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <CardList>
          {results.slice(0, VISIBLE_RESULTS).map((client) => (
            <ListRow
              key={client._id}
              title={client.name}
              subtitle={describeContact(client) || undefined}
              right={
                client.noShowCount > 0 ? (
                  <Badge
                    label={client.noShowCount === 1 ? '1 assenza' : `${client.noShowCount} assenze`}
                    tone="danger"
                  />
                ) : (
                  <View />
                )
              }
              onPress={() =>
                onChange({
                  kind: 'existing',
                  id: client._id,
                  name: client.name,
                  phone: client.phone,
                  hasAccount: client.hasAccount,
                })
              }
              testID={`client-option-${client.name}`}
            />
          ))}
          {text.trim() !== '' ? (
            <ListRow
              icon={UserPlusIcon}
              title={looksLikePhone ? 'Nuovo cliente con questo numero' : `Nuovo cliente: ${text.trim()}`}
              right={<View />}
              onPress={() =>
                onChange(
                  looksLikePhone
                    ? { kind: 'new', name: '', phone: text.trim() }
                    : { kind: 'new', name: text.trim(), phone: '' },
                )
              }
              testID="client-option-new"
            />
          ) : null}
        </CardList>
      )}
      {results !== undefined && results.length === 0 && text.trim() === '' ? (
        <AppText variant="small">
          La rubrica è vuota: scrivi il nome del cliente per aggiungerlo al volo.
        </AppText>
      ) : null}
      {results !== undefined && results.length > VISIBLE_RESULTS ? (
        <AppText variant="small">Scrivi qualche lettera per restringere l’elenco.</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  loading: { paddingVertical: spacing.lg },
  selected: { flexDirection: 'row', alignItems: 'center' },
  selectedText: { flex: 1, gap: 2 },
  newHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
