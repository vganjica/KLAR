// App-level privacy + lock helpers.
// Closes PRODUCT_AUDIT.md tier 2.4 (no app-level biometric lock), tier 2.5
// (screenshot blocking), tier 2.6 (background blur on iOS Recents).
//
// Three primitives, designed as React hooks so screens opt in:
//   • useScreenCaptureBlock()     — prevents OS screenshots while screen is mounted
//   • usePrivacyOverlay()         — renders a black overlay when app goes to background
//   • useAppLock(options)         — biometric/passcode gate on app foreground when
//                                    profiles.app_lock_enabled is true
//
// Each is no-op-safe on web and gracefully degrades when the underlying
// expo module isn't available.

import { useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';
import { requireBiometric } from './biometric';

/* ─────────────────────────────────────────────────────────────────────────────
 * Screenshot blocking — call from screens that show payment/financial data.
 * Android prevents the screenshot; iOS prevents OS Recents previews from
 * surfacing a preview of the screen.
 * ───────────────────────────────────────────────────────────────────────────── */
export function useScreenCaptureBlock(): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    (async () => {
      try {
        await ScreenCapture.preventScreenCaptureAsync('klar-pay-flow');
      } catch {
        /* no-op on platforms without support */
      }
    })();
    return () => {
      cancelled = true;
      if (Platform.OS === 'web') return;
      ScreenCapture.allowScreenCaptureAsync('klar-pay-flow').catch(() => {
        /* no-op */
      });
    };
  }, []);
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Privacy overlay state — true while the app is backgrounded or transitioning,
 * so screens can render a black/blur cover. Use in the root layout for
 * blanket coverage, or per-screen for selective protection.
 * ───────────────────────────────────────────────────────────────────────────── */
export function usePrivacyOverlay(): boolean {
  const [obscured, setObscured] = useState(false);
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      // 'inactive' fires during the app-switcher / Recents preview moment on iOS
      // and on Android during transitions. Cover the screen for both.
      setObscured(state !== 'active');
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, []);
  return obscured;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * App-level biometric lock. Tracks "is the app currently unlocked?" and
 * prompts for biometric on first foreground if the user has enabled it.
 *
 * Usage (in the root layout):
 *
 *   const { locked, unlock } = useAppLock({
 *     enabled: profile?.app_lock_enabled ?? false,
 *   });
 *   if (locked) return <LockScreen onUnlock={unlock} />;
 *
 * The lock auto-engages on background (so foregrounding always re-prompts).
 * ───────────────────────────────────────────────────────────────────────────── */
export interface UseAppLockOpts {
  enabled: boolean;
  /** Cents threshold above which biometric is required for ANY action. Defaults to ignored. */
  forceBiometricAbove?: number;
}

export interface AppLockHandle {
  /** True when the app is locked and the user needs to authenticate. */
  locked: boolean;
  /** Trigger the unlock flow. Returns true on success. */
  unlock: () => Promise<boolean>;
  /** Manually re-engage the lock (e.g., on logout). */
  lock: () => void;
  /** Last unlock attempt's denial reason, surface in UI. */
  lastDenyReason: string | null;
}

export function useAppLock(opts: UseAppLockOpts): AppLockHandle {
  const { enabled } = opts;
  // Start LOCKED if enabled — first foreground requires biometric.
  const [locked, setLocked] = useState<boolean>(enabled);
  const [lastDenyReason, setLastDenyReason] = useState<string | null>(null);
  const wasBackgroundedRef = useRef(false);

  // Track app state — backgrounding re-locks, foregrounding triggers a prompt.
  useEffect(() => {
    if (!enabled) return;
    const onChange = (state: AppStateStatus) => {
      if (state === 'background') {
        wasBackgroundedRef.current = true;
        setLocked(true);
      } else if (state === 'active' && wasBackgroundedRef.current) {
        // Don't auto-prompt — let the LockScreen render and the user tap.
        // Auto-prompting on every app-switch is hostile.
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [enabled]);

  // Re-evaluate when the user toggles the setting.
  useEffect(() => {
    if (!enabled) setLocked(false);
  }, [enabled]);

  const unlock = async (): Promise<boolean> => {
    setLastDenyReason(null);
    const result = await requireBiometric({
      alwaysPrompt: true,
      promptMessage: 'Unlock KLAR',
      fallbackLabel: 'Use Passcode',
    });
    if (result.ok) {
      setLocked(false);
      return true;
    }
    setLastDenyReason(result.reason ?? 'unknown');
    return false;
  };

  const lock = () => setLocked(true);

  return { locked, unlock, lock, lastDenyReason };
}
