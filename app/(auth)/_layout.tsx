import { Stack } from 'expo-router';
import { Colors } from '@/constants/colors';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.bg.primary },
        animation: 'slide_from_right',
        animationDuration: 280,
      }}
    >
      <Stack.Screen name="splash" options={{ animation: 'fade' }} />
      <Stack.Screen name="problem" />
      <Stack.Screen name="promise" />
      <Stack.Screen name="phone" />
      <Stack.Screen name="otp" />
      <Stack.Screen name="name" />
      <Stack.Screen name="kyc" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="bank-detection" />
      <Stack.Screen name="add-bank" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="banks-connected" options={{ animation: 'fade', gestureEnabled: false }} />
    </Stack>
  );
}
