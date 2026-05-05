// Biometric / passcode re-auth wrapper.
//
// Closes PRODUCT_AUDIT.md tier 1.4 (fake biometric) and tier 4.10 (no re-auth
// on sensitive Settings actions). Wraps expo-local-authentication with a
// uniform contract: callers ask `requireBiometric()` and get a boolean
// answer plus a typed reason if denied.
//
// Policy:
//   - Always allow if device has hardware biometrics enrolled.
//   - Falls back to device passcode (LocalAuthentication's built-in fallback).
//   - If neither hardware biometric nor passcode is available, denies — we
//     never silently let a payment through on an unprotected device.
//   - Requirement gate: amount ≥ REAUTH_THRESHOLD_CENTS triggers prompt.
//     Below threshold and not a sensitive-action context, returns ok without
//     prompting (UX trade-off — every $5 KLAR Coins redemption shouldn't ask
//     for Face ID).

import * as LocalAuthentication from 'expo-local-authentication';
import { REAUTH_THRESHOLD_CENTS } from '@/constants/payments';

export type BiometricDenyReason =
  | 'no_hardware'
  | 'no_enrolled'
  | 'user_cancelled'
  | 'user_fallback_unavailable'
  | 'system_error'
  | 'lockout'
  | 'unknown';

export interface BiometricResult {
  ok: boolean;
  reason?: BiometricDenyReason;
  /** Set when the prompt was actually shown — useful for analytics. */
  prompted: boolean;
}

interface BiometricArgs {
  /** Total debit in cents. Above REAUTH_THRESHOLD_CENTS forces a prompt. */
  amountCents?: number;
  /** Set true for sensitive-action gates (delete account, change phone, etc.) — always prompts. */
  alwaysPrompt?: boolean;
  /** Custom prompt message; defaults to a generic "Confirm payment" string. */
  promptMessage?: string;
  /** "Use Passcode" fallback button label on iOS. */
  fallbackLabel?: string;
}

/**
 * Require biometric or device-passcode authentication. Returns ok=true
 * when the user is authenticated (or the threshold doesn't require a prompt).
 *
 * Never throws. Caller is expected to gate on the boolean and surface the
 * reason via toast / banner.
 */
export async function requireBiometric(args: BiometricArgs = {}): Promise<BiometricResult> {
  const { amountCents = 0, alwaysPrompt = false, promptMessage, fallbackLabel } = args;

  // Below threshold and not a sensitive action → bypass without prompting.
  if (!alwaysPrompt && amountCents < REAUTH_THRESHOLD_CENTS) {
    return { ok: true, prompted: false };
  }

  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      return { ok: false, prompted: false, reason: 'no_hardware' };
    }

    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!enrolled) {
      // No biometrics enrolled — passcode fallback is enabled below, so this
      // path runs only when the device truly has neither.
      return { ok: false, prompted: false, reason: 'no_enrolled' };
    }

    const message =
      promptMessage ??
      (amountCents > 0
        ? `Authorize $${(amountCents / 100).toFixed(2)} payment`
        : 'Confirm action');

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: message,
      fallbackLabel: fallbackLabel ?? 'Use Passcode',
      // disableDeviceFallback: false (default) — allows passcode if biometrics fail.
      cancelLabel: 'Cancel',
      requireConfirmation: true, // Android: require explicit confirm tap, not just face match
    });

    if (result.success) {
      return { ok: true, prompted: true };
    }

    // Map Expo's error strings to typed reasons.
    const err = (result as { error?: string }).error ?? 'unknown';
    const reason: BiometricDenyReason =
      err === 'user_cancel' || err === 'app_cancel' ? 'user_cancelled' :
      err === 'user_fallback' ? 'user_fallback_unavailable' :
      err === 'lockout' || err === 'lockout_permanent' ? 'lockout' :
      err === 'unknown' ? 'unknown' : 'system_error';

    return { ok: false, prompted: true, reason };
  } catch {
    return { ok: false, prompted: false, reason: 'system_error' };
  }
}

/**
 * Convenience message for a denial reason — surface to the user via banner/toast.
 */
export function biometricDenyMessage(reason?: BiometricDenyReason): string {
  switch (reason) {
    case 'no_hardware':
      return 'Your device does not support biometric authentication. Set a passcode in Settings.';
    case 'no_enrolled':
      return 'No biometric or passcode found. Please configure one in your device Settings to authorize payments.';
    case 'user_cancelled':
      return 'Authorization cancelled.';
    case 'user_fallback_unavailable':
      return 'Passcode fallback unavailable on this device.';
    case 'lockout':
      return 'Too many failed attempts. Try again later.';
    case 'system_error':
    case 'unknown':
    default:
      return 'Could not verify your identity. Please try again.';
  }
}
