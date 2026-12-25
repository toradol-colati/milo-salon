import { StyleSheet, View } from 'react-native';

import { callPhone } from '@/lib/call';
import type { ShopWindow } from '@/lib/types';
import { colors, spacing } from '@/theme';
import { capitalize, formatMinutes, WEEKDAYS } from '@shared/format';
import { formatPhone } from '@shared/phone';

import { Card, CardList, ListRow } from './card';
import { useFeedback } from './feedback';
import { MapPinIcon, PhoneIcon } from './icons';
import { AppText } from './text';

/** Chiama il negozio, o spiega che da qui non si può. */
export function useCallShop() {
  const feedback = useFeedback();
  return (phone: string) =>
    void callPhone(phone).then((ok) => {
      if (!ok) {
        feedback.toast(`Da questo dispositivo non si può telefonare. Il numero è ${formatPhone(phone)}.`, {
          tone: 'error',
        });
      }
    });
}

/** Dove siamo e come chiamarci. */
export function ShopContacts({ shop }: { shop: ShopWindow }) {
  const callShop = useCallShop();
  if (shop.address === '' && shop.phone === '') return null;
  return (
    <CardList>
      {shop.address ? <ListRow icon={MapPinIcon} title={shop.address} subtitle={shop.shopName} /> : null}
      {shop.phone ? (
        <ListRow
          icon={PhoneIcon}
          title={formatPhone(shop.phone)}
          subtitle="Tocca per chiamare"
          onPress={() => callShop(shop.phone)}
          testID="shop-call"
        />
      ) : null}
    </CardList>
  );
}

/** Gli orari della settimana, un giorno per riga. */
export function OpeningHours({ shop, today }: { shop: ShopWindow; today: number }) {
  return (
    <Card style={styles.hours}>
      {shop.weeklyHours.map((bands, index) => (
        <View key={WEEKDAYS[index]} style={styles.day}>
          <AppText variant={index === today ? 'bodyStrong' : 'body'}>
            {capitalize(WEEKDAYS[index])}
          </AppText>
          <AppText
            variant={index === today ? 'bodyStrong' : 'body'}
            color={bands.length === 0 ? colors.muted : undefined}
            style={styles.bands}>
            {bands.length === 0
              ? 'Chiuso'
              : bands
                  .map((band) => `${formatMinutes(band.start)} – ${formatMinutes(band.end)}`)
                  .join('   ')}
          </AppText>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  hours: { gap: spacing.sm },
  day: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  bands: { fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 1 },
});
