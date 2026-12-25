import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/button';
import { Badge, CardListSkeleton, ListRow } from '@/components/card';
import { ScreenTop } from '@/components/connection-notice';
import { EmptyState } from '@/components/feedback';
import { TextField } from '@/components/fields';
import { SearchIcon, UserPlusIcon, UsersIcon } from '@/components/icons';
import { AppText } from '@/components/text';
import { countNoShows } from '@/lib/appointments';
import { useSessionPaginatedQuery } from '@/lib/convex';
import { useDebounced } from '@/lib/hooks';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatPhone } from '@shared/phone';

/** Quante schede arrivano per volta scorrendo la rubrica. */
const PAGE_SIZE = 40;

export default function ClientsScreen() {
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 200);
  const { results, status, loadMore } = useSessionPaginatedQuery(api.clients.list, { search }, PAGE_SIZE);
  // Mentre arriva la prima pagina di una nuova ricerca resta a schermo l'elenco di prima.
  const [shown, setShown] = useState<typeof results | undefined>(undefined);
  if (status !== 'LoadingFirstPage' && shown !== results) {
    setShown(results);
  }
  const clients = status === 'LoadingFirstPage' ? shown : results;

  return (
    <View style={styles.screen}>
      <ScreenTop />
      <View style={styles.header}>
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
        <View style={styles.list}>
          <CardListSkeleton rows={8} label="Carico la rubrica" />
        </View>
      ) : (
        <FlatList
          data={clients}
          keyExtractor={(client) => client._id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (status === 'CanLoadMore') loadMore(PAGE_SIZE);
          }}
          ListFooterComponent={
            status === 'LoadingMore' ? (
              <AppText variant="small" style={styles.footer}>
                Carico altri clienti…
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
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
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
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  footer: { textAlign: 'center', paddingTop: spacing.lg },
});
