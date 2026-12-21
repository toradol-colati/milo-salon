import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CalendarDaysIcon,
  CalendarOffIcon,
  SettingsIcon,
  UsersIcon,
  type IconComponent,
} from '@/components/icons';
import { colors, fonts } from '@/theme';

function tabIcon(Icon: IconComponent) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon color={color as string} size={24} strokeWidth={focused ? 2.25 : 1.9} />;
  };
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.inkStrong,
        tabBarInactiveTintColor: colors.faint,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 62 + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 6,
        },
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11, lineHeight: 14 },
        sceneStyle: { backgroundColor: colors.background },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Agenda', tabBarIcon: tabIcon(CalendarDaysIcon) }} />
      <Tabs.Screen name="clients" options={{ title: 'Clienti', tabBarIcon: tabIcon(UsersIcon) }} />
      <Tabs.Screen name="blocks" options={{ title: 'Chiusure', tabBarIcon: tabIcon(CalendarOffIcon) }} />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Impostazioni', tabBarIcon: tabIcon(SettingsIcon) }}
      />
    </Tabs>
  );
}
