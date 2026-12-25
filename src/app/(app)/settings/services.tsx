import { router } from 'expo-router';

import { Button } from '@/components/button';
import { Badge, CardList, CardListSkeleton, ListRow } from '@/components/card';
import { EmptyState } from '@/components/feedback';
import { PlusIcon, ScissorsIcon } from '@/components/icons';
import { Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';
import { useSessionQuery } from '@/lib/convex';
import { api } from '@convex/_generated/api';
import { formatDuration, formatPrice } from '@shared/format';

export default function ServicesScreen() {
  const services = useSessionQuery(api.services.list, { includeInactive: true });

  return (
    <Screen header={<ScreenHeader title="Servizi e prezzi" />}>
      {services === undefined ? (
        <CardListSkeleton rows={4} label="Carico i servizi" />
      ) : services.length === 0 ? (
        <EmptyState
          icon={ScissorsIcon}
          title="Nessun servizio"
          message="Aggiungi il primo: senza servizi non si possono prendere appuntamenti."
        />
      ) : (
        <>
          <AppText variant="small">
            Tocca un servizio per cambiare nome, durata o prezzo. La durata decide quanto spazio
            occupa in agenda.
          </AppText>
          <CardList>
            {services.map((service) => (
              <ListRow
                key={service._id}
                title={service.name}
                subtitle={`${formatDuration(service.durationMinutes)} · ${formatPrice(service.priceCents)}`}
                right={service.active ? undefined : <Badge label="Non attivo" />}
                onPress={() =>
                  router.push({ pathname: '/settings/service', params: { id: service._id } })
                }
                testID={`service-row-${service.name}`}
              />
            ))}
          </CardList>
        </>
      )}
      <Button
        label="Nuovo servizio"
        icon={PlusIcon}
        variant="secondary"
        onPress={() => router.push('/settings/service')}
        testID="services-add"
      />
    </Screen>
  );
}
