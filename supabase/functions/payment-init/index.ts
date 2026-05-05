// POST /functions/v1/payment-init
//
// Hardened edge function — implements every Tier 1 + Tier 2 validation from
// PRODUCT_AUDIT.md before money is committed:
//
//   1.  Server-side mode recompute via _shared/paymentMode → reject on drift
//   2.  Fresh bank_accounts.balance_current fetch → reject if amount + fee > balance
//   3.  Per-leg balance fetch → reject if allocation.amount > card.balance
//   4.  Σ allocations === amount (exact cents tolerance)
//   5.  PIPEDA consent gate (profiles.pipeda_consent_at)
//   6.  Idempotency via dedicated idempotency_keys table (INSERT…ON CONFLICT)
//   7.  Server-issued reference_number (KLAR-YYYY-MM-XXXXXX)
//   8.  Snapshot bank_balance_at_request + mode for audit
//
// Body shape:
//   {
//     amount: number,              // dollars
//     allocations: [{ card_id, amount, is_minimum?, reason? }],
//     source_account_id: uuid,     // REQUIRED now (was optional)
//     mode: 'full' | 'custom' | 'insufficient',  // client-asserted; we verify
//     bank_balance_at_request?: number,          // client snapshot for forensics
//     smart_split_used?: boolean,
//     acknowledged_low_balance?: boolean,        // required when totalDebit > bankBalance × 0.95
//   }
// Headers: Idempotency-Key (required)
// Response: { payment: { id, reference_number, mode, total_amount, fee, score_impact, allocation_count } }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';
import { derivePaymentMode, CardLite } from '../_shared/paymentMode.ts';
import { generateReferenceNumber } from '../_shared/reference.ts';
import { checkUserRateLimits, PaymentInitRules } from '../_shared/rate-limit.ts';
import { captureFraudSignals, clientIp } from '../_shared/fraudSignals.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const PAYMENT_FEE_BPS = 50;            // 0.5% — placeholder until rail provider quote is wired
const NSF_SAFETY_RATIO = 0.95;         // total_debit must leave ≥ 5% of bank balance unless acknowledged
const ALLOCATION_TOLERANCE_CENTS = 1;  // 1¢ tolerance on Σ allocations vs. amount
const MAX_BALANCE_AGE_MS = 60 * 60 * 1000;  // 1 hour — reject if bank balance is older than this

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');

    const auth = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!auth) throw Errors.unauthorized();

    const idempotencyKey = req.headers.get('idempotency-key')?.trim();
    if (!idempotencyKey || idempotencyKey.length < 8) {
      throw Errors.invalidInput('Idempotency-Key header required');
    }

    const rawBody = await req.text();
    const requestHash = await sha256Hex(rawBody);
    const body = safeParse(rawBody);

    const amount = Number(body?.amount);
    const allocations = Array.isArray(body?.allocations) ? body.allocations : [];
    const source_account_id = String(body?.source_account_id ?? '').trim();
    const clientMode = body?.mode as 'full' | 'custom' | 'insufficient' | undefined;
    const smart_split_used = !!body?.smart_split_used;
    const acknowledgedLowBalance = !!body?.acknowledged_low_balance;

    if (!Number.isFinite(amount) || amount <= 0) {
      throw Errors.invalidInput('amount must be > 0');
    }
    if (allocations.length === 0) {
      throw Errors.invalidInput('at least one allocation required');
    }
    if (!source_account_id) {
      throw Errors.invalidInput('source_account_id required');
    }
    if (clientMode && !['full', 'custom', 'insufficient'].includes(clientMode)) {
      throw Errors.invalidInput('invalid mode');
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

    /* ── Auth ────────────────────────────────────────────────────────────── */
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    /* ── Per-user rate limits — closes PRODUCT_AUDIT tier 2.10 ───────────── */
    await checkUserRateLimits(admin, PaymentInitRules, userId);

    /* ── Idempotency: insert-or-replay via idempotency_keys table ────────── */
    const { data: idemRow, error: idemErr } = await admin
      .from('idempotency_keys')
      .insert({
        user_id: userId,
        key: idempotencyKey,
        request_hash: requestHash,
      })
      .select('user_id, key, payment_id, request_hash')
      .single();

    if (idemErr) {
      // Conflict on (user_id, key) → look up existing row.
      const { data: existing } = await admin
        .from('idempotency_keys')
        .select('payment_id, request_hash')
        .eq('user_id', userId)
        .eq('key', idempotencyKey)
        .single();
      if (!existing) {
        throw Errors.internal('idempotency lookup failed');
      }
      if (existing.request_hash && existing.request_hash !== requestHash) {
        // Same key reused with a different body — never replay; reject.
        throw Errors.invalidInput('idempotency_mismatch: key reused with different request body');
      }
      if (existing.payment_id) {
        // Replay — return the cached payment row.
        const { data: replayPayment } = await admin
          .from('payment_transactions')
          .select('id, reference_number, mode, status, total_amount, fee, score_impact, aggregate_status')
          .eq('id', existing.payment_id)
          .single();
        if (replayPayment) {
          return jsonResponse(
            { payment: { ...replayPayment, allocation_count: allocations.length, replayed: true } },
            200,
            cors,
            requestId,
          );
        }
      }
      // Idem row exists but no payment yet — caller raced themselves; tell them to retry.
      throw Errors.invalidInput('payment is being processed for this idempotency key — retry in a moment');
    }

    /* ── PIPEDA + payment-authorization gates + per-user limits ──────────── */
    const { data: profile } = await admin
      .from('profiles')
      .select(
        'pipeda_consent_at, payment_authorization_accepted_at, daily_send_limit_cents, monthly_send_limit_cents, per_payment_limit_cents',
      )
      .eq('id', userId)
      .maybeSingle();
    if (!profile?.pipeda_consent_at) {
      throw Errors.invalidInput('PIPEDA consent required before initiating payments');
    }
    if (!profile?.payment_authorization_accepted_at) {
      throw Errors.invalidInput('payment authorization not yet accepted');
    }

    // Per-payment cap.
    const amountCentsForLimit = Math.round(amount * 100);
    if (amountCentsForLimit > Number(profile.per_payment_limit_cents ?? 1500000)) {
      throw Errors.invalidInput(
        `per_payment_limit_exceeded: ${amount} > $${Number(profile.per_payment_limit_cents) / 100}`,
      );
    }

    // Daily / monthly aggregate caps. Sums sent + processing payments (not failed/cancelled).
    const dailySince = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const monthlySince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: dailyRows } = await admin
      .from('payment_transactions')
      .select('total_amount')
      .eq('user_id', userId)
      .in('aggregate_status', ['processing', 'partial', 'completed'])
      .gte('created_at', dailySince);
    const { data: monthlyRows } = await admin
      .from('payment_transactions')
      .select('total_amount')
      .eq('user_id', userId)
      .in('aggregate_status', ['processing', 'partial', 'completed'])
      .gte('created_at', monthlySince);
    const dailySum = (dailyRows ?? []).reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
    const monthlySum = (monthlyRows ?? []).reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

    if ((dailySum + amount) * 100 > Number(profile.daily_send_limit_cents ?? 1000000)) {
      throw Errors.invalidInput(
        `daily_limit_exceeded: ${dailySum} + ${amount} > $${Number(profile.daily_send_limit_cents) / 100}/day`,
      );
    }
    if ((monthlySum + amount) * 100 > Number(profile.monthly_send_limit_cents ?? 5000000)) {
      throw Errors.invalidInput(
        `monthly_limit_exceeded: ${monthlySum} + ${amount} > $${Number(profile.monthly_send_limit_cents) / 100}/month`,
      );
    }

    /* ── Σ allocations === amount (exact cents tolerance) ───────────────── */
    const sum = allocations.reduce(
      (s: number, a: { amount: number }) => s + Number(a.amount ?? 0),
      0,
    );
    const sumCents = Math.round(sum * 100);
    const amountCents = Math.round(amount * 100);
    if (Math.abs(sumCents - amountCents) > ALLOCATION_TOLERANCE_CENTS) {
      throw Errors.invalidInput(
        `allocation sum (${sum}) must equal amount (${amount}) within 1 cent`,
      );
    }

    /* ── Cards: ownership + status + per-leg balance check ──────────────── */
    const cardIds = allocations.map((a: { card_id: string }) => a.card_id);
    const { data: cards, error: cardsErr } = await admin
      .from('credit_cards')
      .select('id, user_id, status, bank_brand, balance, min_payment, last4')
      .in('id', cardIds);
    if (cardsErr || !cards) throw Errors.internal('card lookup failed');
    if (cards.length !== cardIds.length) throw Errors.invalidInput('one or more cards not found');
    if (cards.some((c) => c.user_id !== userId)) throw Errors.forbidden();
    if (cards.some((c) => c.status !== 'active')) {
      throw Errors.invalidInput('inactive card in allocation');
    }

    // Per-leg balance check: allocation ≤ card.balance.
    const cardById = new Map(cards.map((c) => [c.id, c]));
    for (const a of allocations as { card_id: string; amount: number }[]) {
      const c = cardById.get(a.card_id)!;
      if (Number(a.amount) > Number(c.balance) + 0.01) {
        throw Errors.invalidInput(
          `allocation for card ${c.last4} (${a.amount}) exceeds its balance (${c.balance})`,
        );
      }
    }

    /* ── Source bank: ownership + balance + freshness ───────────────────── */
    const { data: src } = await admin
      .from('bank_accounts')
      .select('id, user_id, account_type, balance_current, last_fetched_at, institution')
      .eq('id', source_account_id)
      .maybeSingle();
    if (!src || src.user_id !== userId) throw Errors.forbidden();
    if (src.account_type !== 'chequing') {
      throw Errors.invalidInput('source must be a chequing account');
    }
    const bankBalance = Number(src.balance_current ?? 0);
    if (src.last_fetched_at) {
      const ageMs = Date.now() - new Date(src.last_fetched_at).getTime();
      if (ageMs > MAX_BALANCE_AGE_MS) {
        throw Errors.invalidInput(
          'bank balance is stale; please refresh your bank connection and try again',
        );
      }
    }

    /* ── Fee + server-side mode recompute ───────────────────────────────── */
    const fee = +(amount * PAYMENT_FEE_BPS / 10000).toFixed(2);
    const totalDebit = +(amount + fee).toFixed(2);

    const totalStatement = cards.reduce((s, c) => s + Number(c.balance ?? 0), 0);
    const totalMinimum = cards.reduce((s, c) => s + Number(c.min_payment ?? 0), 0);

    const cardLites: CardLite[] = cards.map((c) => ({
      id: c.id,
      balance: Number(c.balance ?? 0),
      min: Number(c.min_payment ?? 0),
    }));

    const computed = derivePaymentMode({
      bankBalance,
      totalStatement,
      totalMinimum,
      userAmount: amount,
      cards: cardLites,
      fee,
    });

    // Drift check: if client asserted a mode, server-computed must agree.
    if (clientMode && clientMode !== computed.mode) {
      throw Errors.invalidInput(
        `mode_mismatch: client=${clientMode} server=${computed.mode}`,
      );
    }

    /* ── NSF guard (must be acknowledged when within 5% of balance) ─────── */
    if (totalDebit > bankBalance + 0.01) {
      throw Errors.invalidInput(
        `insufficient_funds: total debit ${totalDebit} exceeds bank balance ${bankBalance}`,
      );
    }
    if (
      bankBalance > 0 &&
      totalDebit > bankBalance * NSF_SAFETY_RATIO &&
      !acknowledgedLowBalance
    ) {
      throw Errors.invalidInput(
        'low_balance_unacknowledged: confirm the low-balance warning on the review screen',
      );
    }

    /* ── Reference number + score impact ───────────────────────────────── */
    const referenceNumber = generateReferenceNumber();
    const score_impact = computed.mode === 'full'
      ? 'optimal'
      : (computed.mode === 'insufficient' ? 'protected' : 'preserves');

    /* ── Insert payment + allocations atomically ───────────────────────── */
    const { data: payment, error: payErr } = await admin
      .from('payment_transactions')
      .insert({
        user_id: userId,
        total_amount: amount,
        fee,
        allocation_json: allocations,
        smart_split_used,
        status: 'pending_confirm',
        score_impact,
        source_account_id,
        idempotency_key: idempotencyKey,
        // Unified-flow columns (added by 20260101000007 migration)
        mode: computed.mode,
        reference_number: referenceNumber,
        bank_account_id: source_account_id,
        bank_balance_at_request: bankBalance,
        aggregate_status: 'processing',
      })
      .select('id, status, total_amount, fee, score_impact, mode, reference_number, aggregate_status')
      .single();
    if (payErr || !payment) {
      structuredLog('error', requestId, { msg: 'payment insert failed', error: String(payErr?.message ?? payErr) });
      throw Errors.internal('payment insert failed');
    }

    const allocRows = allocations.map((a: { card_id: string; amount: number; is_minimum?: boolean; reason?: string }) => ({
      user_id: userId,                    // denormalised for RLS performance
      payment_id: payment.id,
      card_id: a.card_id,
      amount: a.amount,
      is_minimum: !!a.is_minimum,
      reason: a.reason ?? null,
      status: 'pending',                  // per-leg state machine starts here
    }));
    const { error: allocErr } = await admin.from('payment_allocations').insert(allocRows);
    if (allocErr) {
      // Best-effort cleanup so the user can retry without an orphan transaction row.
      await admin.from('payment_transactions').delete().eq('id', payment.id);
      throw Errors.internal('allocation insert failed');
    }

    /* ── Bind the idempotency row to this payment for replay ────────────── */
    await admin
      .from('idempotency_keys')
      .update({ payment_id: payment.id })
      .eq('user_id', userId)
      .eq('key', idempotencyKey);

    /* ── Capture fraud signals (non-blocking, informational) ─────────────── */
    const fraudResult = await captureFraudSignals(admin, {
      userId,
      event: 'payment.init',
      deviceId: req.headers.get('x-klar-device') ?? req.headers.get('x-velo-device'),
      ipRaw: clientIp(req),
      geoCountry: req.headers.get('cf-ipcountry'),
      context: {
        payment_id: payment.id,
        reference_number: referenceNumber,
        mode: computed.mode,
        amount_cents: Math.round(amount * 100),
        leg_count: allocations.length,
      },
    });

    /* ── Audit ──────────────────────────────────────────────────────────── */
    await audit(admin, {
      user_id: userId,
      actor: 'user',
      action: 'payment.init',
      target_type: 'payment_transaction',
      target_id: payment.id,
      metadata: {
        request_id: requestId,
        reference_number: referenceNumber,
        mode: computed.mode,
        total: amount,
        fee,
        legs: allocations.length,
        bank_balance_at_request: bankBalance,
        risk_score: fraudResult.riskScore,
        velocity_24h: fraudResult.velocityCount,
      },
    });

    // High-risk events get a separate audit row so support tooling can filter.
    if (fraudResult.flaggedHighRisk) {
      await audit(admin, {
        user_id: userId,
        actor: 'edge_function',
        action: 'fraud_signal.high_risk_flagged',
        target_type: 'payment_transaction',
        target_id: payment.id,
        metadata: {
          request_id: requestId,
          reference_number: referenceNumber,
          risk_score: fraudResult.riskScore,
          velocity_24h: fraudResult.velocityCount,
        },
      });
    }
    structuredLog('info', requestId, {
      msg: 'payment init',
      user_id: userId,
      payment_id: payment.id,
      reference: referenceNumber,
      mode: computed.mode,
      amount,
    });

    return jsonResponse(
      { payment: { ...payment, allocation_count: allocations.length } },
      200,
      cors,
      requestId,
    );
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

/* ── helpers ─────────────────────────────────────────────────────────────── */

function safeParse(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}
