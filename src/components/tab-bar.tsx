import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import type { IconComponent } from './icons';
import { AppText } from './text';

/** Icona di ogni scheda, per nome del file che la contiene. */
export type TabIcons = Record<string, IconComponent>;

/**
 * Barra di navigazione in basso. È disegnata dall'app (non dal sistema) così
 * ha lo stesso aspetto e le stesse misure su iPhone, Android e browser.
 */
export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  icons,
}: BottomTabBarProps & { icons: TabIcons }) {
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      <View accessibilityRole="tablist" style={styles.inner}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const { title } = descriptors[route.key].options;
          const label = title ?? route.name;
          const Icon = icons[route.name];
          const color = focused ? colors.inkStrong : colors.faint;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
              testID={`tab-${route.name}`}
              style={styles.tab}>
              {Icon ? <Icon color={color} size={24} strokeWidth={focused ? 2.25 : 1.9} /> : null}
              <AppText style={[styles.label, { color }, focused ? styles.labelFocused : null]}>
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  inner: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
  },
  tab: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: spacing.sm,
  },
  label: { fontFamily: fonts.bodyMedium, fontSize: 11, lineHeight: 14 },
  labelFocused: { fontFamily: fonts.bodySemiBold },
});
