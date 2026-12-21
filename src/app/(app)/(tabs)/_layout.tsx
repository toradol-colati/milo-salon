import { Tabs } from 'expo-router/js-tabs';

import { CalendarDaysIcon, CalendarOffIcon, SettingsIcon, UsersIcon } from '@/components/icons';
import { TabBar, type TabIcons } from '@/components/tab-bar';
import { colors } from '@/theme';

const icons: TabIcons = {
  index: CalendarDaysIcon,
  clients: UsersIcon,
  blocks: CalendarOffIcon,
  settings: SettingsIcon,
};

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} icons={icons} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tabs.Screen name="index" options={{ title: 'Agenda' }} />
      <Tabs.Screen name="clients" options={{ title: 'Clienti' }} />
      <Tabs.Screen name="blocks" options={{ title: 'Chiusure' }} />
      <Tabs.Screen name="settings" options={{ title: 'Impostazioni' }} />
    </Tabs>
  );
}
