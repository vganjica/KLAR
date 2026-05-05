import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { Colors } from '@/constants/colors';
import { initSentry, setSentryUser } from '@/lib/sentry';
import { ErrorBoundary } from '@/components/ErrorBoundary';

initSentry();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

export default function RootLayout() {
  const { setSession, setProfile } = useAuthStore();
  const { loadFromStorage } = useOnboardingStore();

  const [fontsLoaded] = useFonts({
    'DMSerifDisplay-Regular': require('../assets/fonts/DMSerifDisplay-Regular.ttf'),
    'DMSerifDisplay-Italic': require('../assets/fonts/DMSerifDisplay-Italic.ttf'),
    'DMSans-Regular': require('../assets/fonts/DMSans-VariableFont_opsz,wght.ttf'),
    'DMSans-Medium': require('../assets/fonts/DMSans-VariableFont_opsz,wght.ttf'),
    'DMSans-SemiBold': require('../assets/fonts/DMSans-VariableFont_opsz,wght.ttf'),
    'DMSans-Bold': require('../assets/fonts/DMSans-VariableFont_opsz,wght.ttf'),
    'DMSans-BoldItalic': require('../assets/fonts/DMSans-Italic-VariableFont_opsz,wght.ttf'),
    'JetBrainsMono-Regular': require('../assets/fonts/JetBrainsMono-VariableFont_wght.ttf'),
    'JetBrainsMono-Medium': require('../assets/fonts/JetBrainsMono-VariableFont_wght.ttf'),
  });

  useEffect(() => {
    loadFromStorage();
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setSentryUser(session?.user?.id ?? null);
      if (session?.user) {
        supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle()
          .then(({ data }) => { if (data) setProfile(data); });
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setSentryUser(session?.user?.id ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.bg.primary, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.gold} />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaProvider>
            <StatusBar style="light" backgroundColor={Colors.bg.primary} />
            <Stack screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: Colors.bg.primary },
              animation: 'slide_from_right',
              animationDuration: 280,
            }}>
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
              <Stack.Screen name="pay-review" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="paywall" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="settings" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="store" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="pay-card-select" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="pay-success" options={{ animation: 'fade' }} />
            </Stack>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
