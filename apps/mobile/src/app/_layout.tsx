import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/lib/auth';
import { FamilyProvider, useFamily } from '@/lib/family';
import { I18nProvider } from '@/lib/i18n';
import { registerForPush } from '@/lib/push';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading: authLoading } = useAuth();
  const { current, loading: familyLoading } = useFamily();
  const ready = !authLoading && (!session || !familyLoading);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  const userId = session?.user.id;
  const hasFamily = !!current;
  useEffect(() => {
    if (userId && hasFamily) registerForPush(userId).catch((e) => console.warn('push', e));
  }, [userId, hasFamily]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="child-login" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !current}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !!current}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <I18nProvider>
          <FamilyProvider>
            <RootNavigator />
          </FamilyProvider>
        </I18nProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
