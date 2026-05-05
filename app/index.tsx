import { View, ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuthStore } from '@/stores/authStore';
import { Colors } from '@/constants/colors';

/**
 * Root redirect — runs after fonts + auth session bootstrapped in _layout.tsx.
 *
 * Redirect rules:
 *   no JWT                            → /(auth)/splash
 *   JWT, no profile.full_name         → /(auth)/name      (resume — name not entered)
 *   JWT, no profile.kyc_complete      → /(auth)/kyc       (resume — verify identity)
 *   JWT, kyc done, no cards yet       → /(auth)/bank-detection (resume — connect bank)
 *   JWT, fully onboarded              → /(tabs)           (dashboard home)
 */
export default function RootIndex() {
  const { session, profile, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.bg.primary, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.gold} />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/(auth)/splash" />;
  }

  if (profile && !profile.full_name) {
    return <Redirect href="/(auth)/name" />;
  }

  if (profile && !profile.kyc_complete) {
    return <Redirect href="/(auth)/kyc" />;
  }

  return <Redirect href="/(tabs)" />;
}
