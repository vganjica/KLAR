// Device session tracking — closes PRODUCT_AUDIT tier 2.1/2.2/2.3 (no device
// binding, no inactivity timeout, unbounded concurrent sessions).
//
// On every app boot:
//   1. Read or generate a stable `device_id` from SecureStore.
//   2. Register/update a row in `device_sessions` keyed on (user_id, device_id).
//   3. Touch `last_seen_at` and `profiles.last_activity_at` so server-side
//      inactivity middleware can reject stale sessions.
//
// On login: same flow — every login bumps last_seen_at for the device row.
// On logout: marks the device session revoked.
//
// The actual enforcement (max-N concurrent sessions, idle-timeout reject)
// lives in the edge functions; this file just keeps the data fresh.

import * as SecureStore from 'expo-secure-store';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { addBreadcrumb, captureError } from './sentry';

const DEVICE_ID_KEY = 'klar.device.id';
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 min; matches PRODUCT_AUDIT 2.2

let cachedDeviceId: string | null = null;

/** Get or create a stable per-install device identifier. Persisted in SecureStore. */
export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (existing && existing.length >= 16) {
      cachedDeviceId = existing;
      return existing;
    }
    // Try the OS-issued install id first (free + stable across launches),
    // fall back to a generated UUID we persist ourselves.
    const installed =
      (await Application.getIosIdForVendorAsync().catch(() => null)) ??
      Application.getAndroidId() ??
      null;
    const id = installed ?? cryptoUUID();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
    cachedDeviceId = id;
    return id;
  } catch (e) {
    if (__DEV__) console.warn('[deviceSession] failed to read SecureStore', e);
    // Last-resort: in-memory only. Better than crashing.
    const fallback = cryptoUUID();
    cachedDeviceId = fallback;
    return fallback;
  }
}

function cryptoUUID(): string {
  // Tiny UUIDv4 — good enough for a stable device id local to this device.
  const c: { getRandomValues?: (a: Uint8Array) => Uint8Array } | undefined =
    (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) {
    const arr = new Uint8Array(16);
    c.getRandomValues(arr);
    arr[6] = (arr[6] & 0x0f) | 0x40;
    arr[8] = (arr[8] & 0x3f) | 0x80;
    const h = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  // Math.random fallback — not crypto-safe, only used if WebCrypto isn't available.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

interface RegisterOpts {
  userId: string;
  deviceName?: string;
}

/**
 * Upsert this device's session row for the user. Call on app boot when a
 * session is present, and again on any login event.
 */
export async function registerDeviceSession({ userId, deviceName }: RegisterOpts): Promise<void> {
  try {
    const deviceId = await getDeviceId();
    const payload = {
      user_id: userId,
      device_id: deviceId,
      device_name: deviceName ?? null,
      os: Platform.OS,
      os_version: String(Platform.Version),
      app_version: String(Application.nativeApplicationVersion ?? 'dev'),
      last_seen_at: new Date().toISOString(),
    };
    // Upsert on the natural key (user_id, device_id).
    const { error } = await supabase.from('device_sessions').upsert(payload, {
      onConflict: 'user_id,device_id',
    });
    if (error && __DEV__) console.warn('[deviceSession] upsert failed', error);
    // Touch last_activity_at so server-side inactivity timeout has fresh data.
    await supabase
      .from('profiles')
      .update({ last_activity_at: new Date().toISOString() })
      .eq('id', userId);
    addBreadcrumb('auth', 'device session registered', { device_id: deviceId });
  } catch (e) {
    captureError(e, { kind: 'deviceSession.register' });
  }
}

/** Mark this device's session row as revoked (use on logout / explicit revoke). */
export async function revokeDeviceSession(userId: string): Promise<void> {
  try {
    const deviceId = await getDeviceId();
    await supabase
      .from('device_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('device_id', deviceId);
  } catch (e) {
    captureError(e, { kind: 'deviceSession.revoke' });
  }
}

/**
 * Lightweight heartbeat — call on each user-initiated screen navigation so
 * inactivity timeout has a fresh signal. Cheap (single UPDATE).
 */
export async function pingActivity(userId: string): Promise<void> {
  try {
    await supabase
      .from('profiles')
      .update({ last_activity_at: new Date().toISOString() })
      .eq('id', userId);
  } catch {
    // best-effort, no surfacing
  }
}

/**
 * Client-side helper to decide whether the current session is past the
 * inactivity threshold. Real enforcement is server-side (edge functions read
 * `profiles.last_activity_at` and reject). This is for UX only.
 */
export function isSessionStale(lastActivityIso: string | null | undefined): boolean {
  if (!lastActivityIso) return false;
  return Date.now() - new Date(lastActivityIso).getTime() > INACTIVITY_TIMEOUT_MS;
}

export const INACTIVITY_TIMEOUT_MS_EXPORT = INACTIVITY_TIMEOUT_MS;
