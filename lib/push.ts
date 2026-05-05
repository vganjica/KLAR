// Push notifications — Expo Notifications wrapper.
//
// Required install before this works:
//   npx expo install expo-notifications expo-device
//
// Like the Sentry wrapper, kept dynamic so the project compiles without the dep
// in early dev. Once installed, replace the dynamic require blocks.
//
// Server side: notifications are sent to expo-push tokens via the Expo Push API
// from a future `notification-send` edge function. The token is stored on
// `profiles.expo_push_token` so any server-side trigger (payment due, expiry,
// score change) can dispatch a push without rendezvous.

import { Platform } from 'react-native';
import { supabase } from './supabase';

let _Notifications: any = null;
let _Device: any = null;

function load(): { Notifications: any; Device: any } | null {
  if (_Notifications === false) return null;
  if (_Notifications) return { Notifications: _Notifications, Device: _Device };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _Notifications = require('expo-notifications');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _Device = require('expo-device');
    return { Notifications: _Notifications, Device: _Device };
  } catch {
    _Notifications = false;
    if (__DEV__) console.warn('[push] expo-notifications not installed; skipping');
    return null;
  }
}

/** Initialise notification handler (foreground display behaviour). Idempotent. */
let _handlerSet = false;
export function initPushHandler(): void {
  const m = load();
  if (!m || _handlerSet) return;
  m.Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
  _handlerSet = true;
}

/** Ask the OS for permission. Returns true if granted. */
export async function requestPushPermission(): Promise<boolean> {
  const m = load();
  if (!m) return false;
  if (!m.Device.isDevice) return false; // Simulator can't receive pushes

  const { status: existing } = await m.Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;

  const { status } = await m.Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/**
 * Register the device with Expo push and persist the token on `profiles`.
 * Call this after auth + KYC complete (we need a `profiles` row to write to).
 * Safe to call multiple times — same token, idempotent upsert.
 */
export async function registerForPush(userId: string): Promise<string | null> {
  const m = load();
  if (!m) return null;
  initPushHandler();

  const granted = await requestPushPermission();
  if (!granted) return null;

  // Android channel for high-priority transactional notifications (payment due, etc.)
  if (Platform.OS === 'android') {
    await m.Notifications.setNotificationChannelAsync('default', {
      name: 'KLAR',
      importance: m.Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#C9AB72',
    });
  }

  const token = await m.Notifications.getExpoPushTokenAsync({
    projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID,
  });
  const expoToken = token.data;

  await supabase.from('profiles').update({ expo_push_token: expoToken }).eq('id', userId);
  return expoToken;
}

/** Clear the token on sign-out so we don't push to logged-out devices. */
export async function clearPushToken(userId: string): Promise<void> {
  await supabase.from('profiles').update({ expo_push_token: null }).eq('id', userId);
}

/** Subscribe to inbound notifications while app is foreground. */
export function onForegroundNotification(cb: (payload: { title?: string; body?: string; data?: unknown }) => void): () => void {
  const m = load();
  if (!m) return () => {};
  const sub = m.Notifications.addNotificationReceivedListener((n: any) => {
    cb({
      title: n?.request?.content?.title,
      body: n?.request?.content?.body,
      data: n?.request?.content?.data,
    });
  });
  return () => sub.remove();
}
