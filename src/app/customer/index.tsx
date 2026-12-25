import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/components/button';
import { Badge, Card, CardList, CardListSkeleton, ListRow } from '@/components/card';
import { Notice } from '@/components/feedback';
import { CalendarPlusIcon, UserIcon } from '@/components/icons';
import { PressableScale, Reveal } from '@/components/motion';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { OpeningHours, ShopContacts } from '@/components/shop-card';
import { AppText } from '@/components/text';
import { CUSTOMER_STATUS } from '@/lib/appointments';
import { usePublicQuery, useSessionQuery } from '@/lib/convex';
import { useNow } from '@/lib/now';
import type { CustomerAppointment } from '@/lib/types';
import { colors, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatDateLong, formatDateTime, formatTime } from '@shared/format';
import { dateKeyOf, dayBounds, diffDays, toShopTime, weekdayOf } from '@shared/time';

/** "Oggi", "Domani", "Tra 5 giorni": quanto manca, a colpo d'occhio. */
function countdown(start: number, now: number): string {
  const days = diffDays(dateKeyOf(now), dateKeyOf(start));
  return days === 0 ? 'Oggi' : days === 1 ? 'Domani' : `Tra ${days} giorni`;
}

export default function CustomerHomeScreen() {
  const now = useNow();
  const today = dateKeyOf(now);
  // Si chiede da inizio giornata: così la lettura cambia una volta al giorno,
  // non ogni minuto. Ciò che oggi è già finito si sposta qui sotto da solo.
  const mine = useSessionQuery(api.customer.appointments, { now: dayBounds(today).start });
  const profile = useSessionQuery(api.customer.profile);
  const shop = usePublicQuery(api.booking.shop);
  const [showAll, setShowAll] = useState(false);

  const upcoming = mine?.upcoming.filter((appointment) => appointment.end > now) ?? [];
  const past = mine
    ? [...mine.upcoming.filter((appointment) => appointment.end <= now).reverse(), ...mine.past]
    : [];
  const canBook = shop?.open === true && profile?.mustCall !== true;
  const full = shop !== undefined && upcoming.length >= shop.maxFutureBookings;

  return (
    <Screen
      header={
        <ScreenHeader
          title={profile ? `Ciao, ${profile.name.split(' ')[0]}` : (shop?.shopName ?? 'Milo Salon')}
          leading="none"
          right={
            <IconButton
              icon={UserIcon}
              label="Il tuo profilo"
              onPress={() => router.push('/customer/profile')}
              testID="customer-profile"
            />
          }
        />
      }>
      {mine === undefined ? (
        <CardListSkeleton rows={2} label="Carico i tuoi appuntamenti" />
      ) : (
        <Reveal style={styles.content}>
          {upcoming.length === 0 ? (
            <Card>
              <AppText variant="subheading">Nessun appuntamento in programma</AppText>
              {canBook ? <AppText>Scegli servizio, giorno e ora: ci vuole un minuto.</AppText> : null}
            </Card>
          ) : (
            <Section title={upcoming.length === 1 ? 'Il tuo appuntamento' : 'I tuoi appuntamenti'}>
              {upcoming.map((appointment) => (
                <UpcomingCard key={appointment._id} appointment={appointment} now={now} />
              ))}
            </Section>
          )}

          {canBook ? (
            full ? (
              <AppText variant="small">
                Hai già il massimo di appuntamenti che si possono prendere dall’app. Per un altro
                chiama il negozio.
              </AppText>
            ) : (
              <Button
                label="Prenota"
                icon={CalendarPlusIcon}
                onPress={() => router.push('/book')}
                testID="customer-book"
              />
            )
          ) : shop !== undefined && profile !== undefined ? (
            <Notice title="Per prenotare chiama il negozio">
              In questo momento non puoi prendere appuntamenti dall’app.
            </Notice>
          ) : null}

          {past.length > 0 ? (
            <Section title="Storico">
              <CardList>
                {(showAll ? past : past.slice(0, 3)).map((appointment) => (
                  <PastRow
                    key={appointment._id}
                    appointment={appointment}
                    year={toShopTime(now).year}
                    canBook={canBook && !full && appointment.bookable}
                  />
                ))}
              </CardList>
              {past.length > 3 && !showAll ? (
                <Button
                  label="Mostra gli altri"
                  variant="ghost"
                  size="compact"
                  onPress={() => setShowAll(true)}
                />
              ) : null}
            </Section>
          ) : null}

          {shop ? (
            <Section title="Il negozio">
              <ShopContacts shop={shop} />
              <OpeningHours shop={shop} today={weekdayOf(today)} />
            </Section>
          ) : null}
        </Reveal>
      )}
    </Screen>
  );
}

function UpcomingCard({ appointment, now }: { appointment: CustomerAppointment; now: number }) {
  const day = formatDateLong(dateKeyOf(appointment.start));
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${appointment.serviceName}, ${day} alle ${formatTime(appointment.start)}. Apri`}
      onPress={() =>
        router.push({ pathname: '/customer/appointment/[id]', params: { id: appointment._id } })
      }
      testID="customer-upcoming">
      <Card>
        <Badge label={countdown(appointment.start, now)} tone="accent" />
        <View>
          <AppText variant="display">{formatTime(appointment.start)}</AppText>
          <AppText variant="subheading">{day}</AppText>
          <AppText>{appointment.serviceName}</AppText>
        </View>
        <AppText variant="smallStrong" color={colors.accentText}>
          Sposta o disdici
        </AppText>
      </Card>
    </PressableScale>
  );
}

function PastRow({
  appointment,
  year,
  canBook,
}: {
  appointment: CustomerAppointment;
  year: number;
  canBook: boolean;
}) {
  const status = CUSTOMER_STATUS[appointment.status];
  return (
    <ListRow
      title={appointment.serviceName}
      subtitle={[formatDateTime(appointment.start, year), ...(status ? [status] : [])].join(' · ')}
      right={
        canBook ? (
          <Button
            label="Riprenota"
            variant="secondary"
            size="compact"
            onPress={() =>
              router.push({ pathname: '/book', params: { service: appointment.serviceId } })
            }
          />
        ) : (
          <View />
        )
      }
    />
  );
}

const styles = StyleSheet.create({ content: { gap: spacing.xl } });
