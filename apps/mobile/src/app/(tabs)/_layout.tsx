import { Tabs } from 'expo-router/js-tabs';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, type ColorValue } from 'react-native';

import { useI18n } from '@/lib/i18n';

function tabIcon(name: SymbolViewProps['name']) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <SymbolView name={name} tintColor={color} size={size} />;
  };
}

export default function TabsLayout() {
  const { t } = useI18n();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#208AEF',
        // Na webe je panel hore (ako menu stránky), na telefóne zostáva dole pod palcom.
        tabBarPosition: Platform.OS === 'web' ? 'top' : 'bottom',
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: t('tabs.board'), tabBarIcon: tabIcon({ ios: 'note.text', android: 'sticky_note_2', web: 'sticky_note_2' }) }}
      />
      <Tabs.Screen
        name="shopping"
        options={{ title: t('tabs.shopping'), tabBarIcon: tabIcon({ ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }) }}
      />
      <Tabs.Screen
        name="tasks"
        options={{ title: t('tabs.tasks'), tabBarIcon: tabIcon({ ios: 'checklist', android: 'checklist', web: 'checklist' }) }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: t('tabs.calendar'),
          tabBarIcon: tabIcon({ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }),
        }}
      />
      <Tabs.Screen
        name="me"
        options={{ title: t('tabs.me'), tabBarIcon: tabIcon({ ios: 'person.circle', android: 'account_circle', web: 'account_circle' }) }}
      />
    </Tabs>
  );
}
