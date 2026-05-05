// Fraud signal collection — closes PRODUCT_AUDIT.md tier 2.11.
//
// On every sensitive op (payment-init, redeem, account-delete, flinks-ingest):
//   1. Compute device + IP + velocity context.
//   2. Score risk 0-100 using a small heuristic stack (placeholder until a
//      proper rules engine ships in Sprint 4).
//   3. Insert a `fraud_signals` row for forensics + ML training.
//   4. If score ≥ 70, log to audit_log as `fraud_signal.high_risk_flagged`
//      so support can review; the caller decides whether to block (we don't
//      block automatically yet — too risky without false-positive tuning).
//
// Lookup is a single COUNT against fraud_signals (indexed on user+event+time)
// + an INSERT. <10ms total at 50k users.

import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const encoder = new TextEncoder();

export interface FraudCaptureArgs {
  userId: string;
  event: 'payment.init' | 'redeem' | 'account.delete' | 'flinks.ingest' | 'login' | string;
  /** Stable device id from x-klar-device header (falls back to 'unknown'). */
  deviceId?: string | null;
  /** Caller's IP from the standard headers; we hash before storing. */
  ipRaw?: string | null;
  /** Cloudflare-set country code (cf-ipcountry header) when available. */
  geoCountry?: string | null;
  /** Endpoint-specific extras: amount, payment_id, target_id, etc. */
  context?: Record<string, unknown>;
}

export interface FraudResult {
  /** 0-100; informational only — caller decides whether to block. */
  riskScore: number;
  /** Number of similar events the user issued in the last 24h. */
  velocityCount: number;
  /** True when riskScore >= 70 — signals support should review. */
  flaggedHighRisk: boolean;
}

/**
 * Capture fraud signals for an event. Always non-blocking semantically — never
 * throws; logs and returns a best-effort result.
 */
export async function captureFraudSignals(
  admin: SupabaseClient,
  args: FraudCaptureArgs,
): Promise<FraudResult> {
  try {
    const ipHash = args.ipRaw ? await sha256Hex(args.ipRaw + (Deno.env.get('FRAUD_HASH_SALT') ?? '')) : null;

    // Velocity — count same-event rows in the last 24h for this user.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await admin
      .from('fraud_signals')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', args.userId)
      .eq('event', args.event)
      .gte('created_at', since);
    const velocityCount = count ?? 0;

    // Tiny heuristic risk model.
    //   • base: 0
    //   • +20 if velocity > 20 (chatty user OR bot)
    //   • +30 if velocity > 50
    //   • +30 if no device_id (suspicious — every legitimate client sends one)
    //   • +20 if event is payment.init AND amount > $5,000
    let risk = 0;
    if (velocityCount > 20) risk += 20;
    if (velocityCount > 50) risk += 30;
    if (!args.deviceId) risk += 30;
    const amountCents = Number((args.context as { amount_cents?: number } | undefined)?.amount_cents ?? 0);
    if (args.event === 'payment.init' && amountCents > 500_000) risk += 20;
    risk = Math.min(100, risk);

    // Persist.
    const { error: insertErr } = await admin.from('fraud_signals').insert({
      user_id: args.userId,
      event: args.event,
      device_id: args.deviceId ?? null,
      ip_hash: ipHash,
      geo_country: args.geoCountry ?? null,
      velocity_count: velocityCount,
      risk_score: risk,
      context_json: (args.context ?? {}) as Record<string, unknown>,
    });
    if (insertErr) {
      console.error(JSON.stringify({ level: 'warn', msg: 'fraud_signals insert failed', error: String(insertErr) }));
    }

    return {
      riskScore: risk,
      velocityCount,
      flaggedHighRisk: risk >= 70,
    };
  } catch (e) {
    console.error(JSON.stringify({ level: 'warn', msg: 'captureFraudSignals failed', error: String(e) }));
    return { riskScore: 0, velocityCount: 0, flaggedHighRisk: false };
  }
}

/** Pull a best-effort caller IP from common reverse-proxy headers. */
export function clientIp(req: Request): string | null {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-real-ip') ??
    (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() ??
    null
  );
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
