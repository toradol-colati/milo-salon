import { StyleSheet, View } from 'react-native';

import { FormSkeleton } from '@/components/fields';
import { Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';
import { usePublicQuery } from '@/lib/convex';
import { spacing } from '@/theme';
import { api } from '@convex/_generated/api';
import { formatDateFull } from '@shared/format';
import { PRIVACY_VERSION, privacyNotice } from '@shared/privacy';

/** L'informativa, leggibile da chiunque prima di registrarsi. */
export default function PrivacyScreen() {
  const shop = usePublicQuery(api.booking.shop);
  return (
    <Screen header={<ScreenHeader title="Informativa sulla privacy" />}>
      {shop === undefined ? (
        <FormSkeleton fields={5} label="Carico l’informativa" />
      ) : (
        <>
          {privacyNotice(shop).map((section) => (
            <View key={section.title} style={styles.section}>
              <AppText accessibilityRole="header" variant="subheading">
                {section.title}
              </AppText>
              {section.paragraphs.map((paragraph) => (
                <AppText key={paragraph} selectable>
                  {paragraph}
                </AppText>
              ))}
            </View>
          ))}
          <AppText variant="small">Versione del {formatDateFull(PRIVACY_VERSION)}.</AppText>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ section: { gap: spacing.sm } });
