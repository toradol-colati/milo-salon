import { Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';

export default function Placeholder() {
  return (
    <Screen bottomInset={false} header={<ScreenHeader title="settings" leading="none" />}>
      <AppText>In costruzione</AppText>
    </Screen>
  );
}
