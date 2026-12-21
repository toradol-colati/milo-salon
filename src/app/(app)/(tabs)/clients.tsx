import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/button';
import { Badge, ListRow } from '@/components/card';
import { EmptyState, Loading } from '@/components/feedback';
import { TextField } from '@/components/fields';
import { SearchIcon, UserPlusIcon, UsersIcon } from '@/components/icons';
import { AppText } from '@/components/text';
import { countNoShows } from '@/lib/appointments';
import { useStaffQuery } from '@/lib/convex';
import { useDebounced } from '@/lib/hooks';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { CLIENT_LIST_LIMIT } from '@shared/defaults';
import { formatPhone } from '@shared/phone';

export default function ClientsScreen() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 200);
  const clients = useStaffQuery(api.clients.list, { search });

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.inner}>
          <View style={styles.titleRow}>
            <AppText accessibilityRole="header" variant="title" style={styles.flex}>
              Clienti
            </AppText>
            <IconButton
              icon={UserPlusIcon}
              label="Nuovo cliente"
              background={colors.accent}
              onPress={() => router.push('/client/new')}
              testID="clients-add"
            />
          </View>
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
            clearButtonMode="while-editing"
            testID="clients-search"
          />
        </View>
      </View>

      {clients === undefined ? (
        <Loading />
      ) : (
        <FlatList
          data={clients}
          keyExtractor={(client) => client._id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          ListFooterComponent={
            search === '' && clients.length >= CLIENT_LIST_LIMIT ? (
              <AppText variant="small" style={styles.footer}>
                {`Sono mostrati i primi ${CLIENT_LIST_LIMIT} clienti in ordine alfabetico. Per trovare gli altri usa la ricerca.`}
              </AppText>
            ) : undefined
          }
          ListEmptyComponent={
            search === '' ? (
              <EmptyState
                icon={UsersIcon}
                title="La rubrica è vuota"
                message="I clienti si aggiungono da soli quando prendi un appuntamento, oppure con il pulsante in alto."
              />
            ) : (
              <EmptyState icon={SearchIcon} title="Nessun cliente trovato" message={`Niente per «${search}».`} />
            )
          }
          renderItem={({ item, index }) => (
            <View
              style={[
                styles.row,
                index === 0 ? styles.rowFirst : null,
                index === clients.length - 1 ? styles.rowLast : null,
              ]}>
              <ListRow
                title={item.name}
                subtitle={item.phone ? formatPhone(item.phone) : 'Senza telefono'}
                right={
                  item.noShowCount > 0 ? (
                    <Badge label={countNoShows(item.noShowCount)} tone="danger" />
                  ) : undefined
                }
                onPress={() => router.push({ pathname: '/client/[id]', params: { id: item._id } })}
                testID={`client-${item.name}`}
              />
            </View>
          )}
        />
      )}
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  list: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  row: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  footer: { textAlign: 'center', paddingTop: spacing.lg },
});
