import { Screen, ScreenHeader } from '@/components/screen';
import { AppText } from '@/components/text';

export default function Placeholder() {
  return (
    <Screen header={<ScreenHeader title="appointment/move" leading="close" />}>
      <AppText>In costruzione</AppText>
    </Screen>
  );
}
