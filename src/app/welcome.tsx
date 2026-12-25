import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Brand } from '@/components/auth-form';
import { Button } from '@/components/button';
import { CardList, ListRow } from '@/components/card';
import { Notice } from '@/components/feedback';
import { CalendarPlusIcon, ScissorsIcon } from '@/components/icons';
import { Bone, Reveal, Skeleton } from '@/components/motion';
import { Screen, Section } from '@/components/screen';
import { OpeningHours, ShopContacts } from '@/components/shop-card';
import { AppText } from '@/components/text';
import { useEndedElsewhere } from '@/lib/auth-client';
import { usePublicQuery } from '@/lib/convex';
import { useNow } from '@/lib/now';
import { radius, spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatDuration, formatPrice } from '@shared/format';
import { dateKeyOf, weekdayOf } from '@shared/time';

/** La vetrina: la prima schermata di chi non è collegato. */
export default function WelcomeScreen() {
  const shop = usePublicQuery(api.booking.shop);
  const endedElsewhere = useEndedElsewhere();
  const today = weekdayOf(dateKeyOf(useNow()));

  return (
    <Screen contentStyle={styles.content}>
      <Brand icon={ScissorsIcon} title={shop?.shopName ?? 'Milo Salon'} />

      {endedElsewhere ? (
        <Notice tone="warning" title="Questo dispositivo è stato scollegato">
          È successo da un altro dispositivo, oppure la password è cambiata. Per rientrare servono
          email e password.
        </Notice>
      ) : null}

      <View style={styles.actions}>
        {shop?.open ? (
          <Button
            label="Prenota un appuntamento"
            icon={CalendarPlusIcon}
            onPress={() => router.push('/book')}
            testID="welcome-book"
          />
        ) : null}
        <Button
          label="Accedi"
          variant={shop?.open ? 'secondary' : 'primary'}
          onPress={() => router.push('/sign-in')}
          testID="welcome-sign-in"
        />
        {shop && !shop.open ? (
          <AppText variant="small" style={styles.center}>
            Le prenotazioni dall’app non sono aperte: per un appuntamento chiama il negozio.
          </AppText>
        ) : null}
      </View>

      {shop === undefined ? (
        <Skeleton label="Carico i dati del negozio" style={styles.content}>
          <Bone height={124} round={radius.card} />
          <Bone height={240} round={radius.card} />
        </Skeleton>
      ) : (
        <Reveal style={styles.content}>
          <ShopContacts shop={shop} />
          {shop.open ? (
            <Section title="Servizi">
              <CardList>
                {shop.services.map((service) => (
                  <ListRow
                    key={service._id}
                    title={service.name}
                    subtitle={formatDuration(service.durationMinutes)}
                    right={
                      service.priceCents === undefined ? (
                        <View />
                      ) : (
                        <AppText variant="number">{formatPrice(service.priceCents)}</AppText>
                      )
                    }
                  />
                ))}
              </CardList>
            </Section>
          ) : null}
          <Section title="Orari">
            <OpeningHours shop={shop} today={today} />
          </Section>
          <Button
            label="Informativa sulla privacy"
            variant="ghost"
            size="compact"
            onPress={() => router.push('/privacy')}
          />
        </Reveal>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.xl, paddingTop: spacing.xl },
  actions: { gap: spacing.sm },
  center: { textAlign: 'center' },
});
