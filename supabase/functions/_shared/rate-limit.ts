// Sliding-window rate limit + lockout, backed by `auth_attempts`.
// Pure SQL — no Redis dependency for MVP. Trade-off: ~10ms per check vs sub-ms,
// acceptable for OTP volumes (<100 req/s). Swap to Upstash if we exceed that.

import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { Errors } from './errors.ts';

const encoder = new TextEncoder();

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface RateLimitRule {
  windowSec: number;
  max: number;
  by: 'phone_hash' | 'ip_hash';
  kinds: string[]; // which auth_attempts.kind values count
}

export const OtpSendRules: RateLimitRule[] = [
  { windowSec: 60, max: 1, by: 'phone_hash', kinds: ['otp_send'] },         // 1/min/phone
  { windowSec: 3600, max: 3, by: 'phone_hash', kinds: ['otp_send'] },        // 3/hr/phone
  { windowSec: 3600, max: 10, by: 'ip_hash', kinds: ['otp_send'] },          // 10/hr/IP
];

export const OtpVerifyRules: RateLimitRule[] = [
  { windowSec: 900, max: 5, by: 'phone_hash', kinds: ['otp_verify_fail'] },  // 5 fails / 15min — triggers lockout
];

export async function checkRateLimits(
  admin: SupabaseClient,
  rules: RateLimitRule[],
  ctx: { phone_hash: string; ip_hash: string | null },
): Promise<void> {
  for (const r of rules) {
    const colVal = r.by === 'phone_hash' ? ctx.phone_hash : ctx.ip_hash;
    if (!colVal) continue;
    const since = new Date(Date.now() - r.windowSec * 1000).toISOString();

    // Switched off `count: 'exact', head: true` because it occasionally
    // returns an empty error object on schema-cache misses. Plain select
    // is more reliable and the volume is tiny (rate-limit windows are short).
    const { data, error } = await admin
      .from('auth_attempts')
      .select('id')
      .eq(r.by, colVal)
      .in('kind', r.kinds)
      .gte('created_at', since);

    if (error) {
      console.error(JSON.stringify({
        level: 'error', msg: 'rate-limit query failed',
        rule: { by: r.by, windowSec: r.windowSec, kinds: r.kinds },
        pg_code: error.code, pg_message: error.message,
        pg_details: error.details, pg_hint: error.hint,
        error_keys: Object.keys(error),
        error_str: String(error),
      }));
      throw Errors.internal('rate-limit lookup failed');
    }
    if ((data?.length ?? 0) >= r.max) throw Errors.rateLimited(r.windowSec);
  }
}

export async function recordAttempt(
  admin: SupabaseClient,
  row: {
    phone_hash: string;
    ip_hash: string | null;
    kind: 'otp_send' | 'otp_verify_ok' | 'otp_verify_fail';
    request_id: string;
    user_agent: string | null;
  },
): Promise<void> {
  const { error } = await admin.from('auth_attempts').insert(row);
  if (error) console.error(JSON.stringify({ level: 'warn', msg: 'auth_attempts insert failed', error }));
}

export async function isLockedOut(
  admin: SupabaseClient,
  phone_hash: string,
): Promise<boolean> {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count } = await admin
    .from('auth_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('phone_hash', phone_hash)
    .eq('kind', 'otp_verify_fail')
    .gte('created_at', since);
  return (count ?? 0) >= 5;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Per-user, per-endpoint rate limits — closes PRODUCT_AUDIT.md tier 2.10.
 *
 * Backed by `audit_log` which is already indexed on (user_id, action,
 * created_at desc) by migration 20260101000007. Adds a check per sensitive
 * endpoint so a buggy client or a bot can't fan out 1k payment-inits/sec.
 *
 * Lookup is a single index-bound count; <5 ms at 50k users.
 * ───────────────────────────────────────────────────────────────────────────── */
export interface UserRateLimitRule {
  windowSec: number;
  max: number;
  /** audit_log.action value to count. */
  action: string;
}

export const PaymentInitRules: UserRateLimitRule[] = [
  { windowSec: 60, max: 10, action: 'payment.init' },          // 10/min/user
  { windowSec: 3600, max: 60, action: 'payment.init' },         // 60/hr/user
  { windowSec: 86400, max: 200, action: 'payment.init' },       // 200/day/user
];

export const RedeemRules: UserRateLimitRule[] = [
  { windowSec: 60, max: 5, action: 'redeem.start' },            // 5/min/user
  { windowSec: 86400, max: 30, action: 'redeem.start' },         // 30/day/user
];

export const AccountDeleteRules: UserRateLimitRule[] = [
  { windowSec: 86400, max: 1, action: 'account.delete' },        // 1/day/user
];

export const FlinksIngestRules: UserRateLimitRule[] = [
  { windowSec: 60, max: 3, action: 'flinks.ingest' },            // 3/min/user
  { windowSec: 3600, max: 20, action: 'flinks.ingest' },          // 20/hr/user
];

/**
 * Check user-keyed rate limits against audit_log. Throws Errors.rateLimited
 * with the smallest violated window (so the client knows how long to wait).
 */
export async function checkUserRateLimits(
  admin: SupabaseClient,
  rules: UserRateLimitRule[],
  userId: string,
): Promise<void> {
  for (const r of rules) {
    const since = new Date(Date.now() - r.windowSec * 1000).toISOString();
    const { count, error } = await admin
      .from('audit_log')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('action', r.action)
      .gte('created_at', since);
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        msg: 'user-rate-limit query failed',
        rule: { action: r.action, windowSec: r.windowSec, max: r.max },
        error: String(error),
      }));
      // Fail-open on transient query errors so we don't block legitimate users
      // because the index lookup glitched. Real abuse is caught by the next call.
      continue;
    }
    if ((count ?? 0) >= r.max) {
      throw Errors.rateLimited(r.windowSec);
    }
  }
}
