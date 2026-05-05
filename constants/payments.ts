// Payment-flow tunables. Centralised here so policy changes don't require
// hunting through edge functions and screens.
//
// All thresholds are expressed in cents to avoid floating-point drift across
// client + edge function boundaries.

/** Re-auth (biometric / passcode) is REQUIRED above this total. */
export const REAUTH_THRESHOLD_CENTS = 50_000; // $500.00

/**
 * NSF safety margin. Payment is flagged as risky when total > bankBalance × NSF_SAFETY_RATIO.
 * 0.95 = "leave at least 5% of bank balance as headroom after this payment".
 */
export const NSF_SAFETY_RATIO = 0.95;

/**
 * Per-payment processing fee charged by KLAR's payment rail (basis points).
 * Updated as the rail provider relationship matures. Stored as bps so
 * `feeCents = amountCents * VOPAY_FEE_BPS / 10_000`.
 *
 * 50 bps = 0.5% — VoPay's published EFT-out tier for sub-$10M annual volume.
 * If the active rail provider charges differently, swap here.
 */
export const PAYMENT_FEE_BPS = 50;

/** Per-leg timeout: rail must confirm within this window or leg → `timeout`. */
export const LEG_TIMEOUT_MS = 120_000; // 2 min

/** Idempotency-key TTL on the server. Payments older than this can be replayed. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24h

/** Reference number prefix shown to the user (`KLAR-2026-05-A8F3X9`). */
export const REFERENCE_PREFIX = 'KLAR';

/** Length of the random suffix on reference numbers (base32 chars). */
export const REFERENCE_RANDOM_LEN = 6;

/** Compute fee for a given amount in cents. Always rounds up to the nearest cent. */
export function computeFeeCents(amountCents: number): number {
  if (amountCents <= 0) return 0;
  return Math.ceil((amountCents * PAYMENT_FEE_BPS) / 10_000);
}
