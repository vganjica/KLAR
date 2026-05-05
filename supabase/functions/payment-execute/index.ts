// POST /functions/v1/payment-execute
//
// Per-leg state machine + rail abstraction. Closes PRODUCT_AUDIT.md tier 1.5
// (silent partial failure). Loads a pending_confirm payment, asks the rail
// provider (MockRail today; VoPay/Trolley/Berkeley when one responds) to push
// each leg, persists per-leg status, and computes the aggregate.
//
// Body:    { payment_id: uuid }
// Headers: Idempotency-Key (must match the init key OR the dedicated execute key)
// Returns: { payment: { id, aggregate_status, reference_number, allocations: [...] } }
//
// State transitions:
//   pending → submitted     (rail accepted)
//   pending → failed        (rail rejected synchronously)
//   submitted → confirmed   (webhook arrived — separate handler, not implemented yet)
//   submitted → timeout     (LEG_TIMEOUT_MS expired — sweeper, not implemented yet)
//
// The MockRail can optionally auto-confirm inline (RAIL_AUTO_CONFIRM=1) so the
// closed-beta E2E flow lights up green without needing a webhook receiver.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';
import { selectRail, PayoutLeg, LegStatus } from '../_shared/paymentRail.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const UUID_RE = /^[0-9a-f-]{36}$/i;
const RAIL_AUTO_CONFIRM = Deno.env.get('RAIL_AUTO_CONFIRM') === '1';

type LoadedAlloc = {
  id: string;
  card_id: string;
  amount: number;
  status: LegStatus;
  credit_cards: { bank_brand: string; last4: string; card_name: string } | null;
};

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
    if (!idempotencyKey) throw Errors.invalidInput('Idempotency-Key required');

    const body = await req.json().catch(() => ({}));
    const payment_id = String(body?.payment_id ?? '').trim();
    if (!UUID_RE.test(payment_id)) throw Errors.invalidInput('invalid payment_id');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    /* ── Load payment + verify ownership ─────────────────────────────────── */
    const { data: payment, error: payErr } = await admin
      .from('payment_transactions')
      .select('id, user_id, total_amount, status, aggregate_status, pad_agreement_id, idempotency_key, reference_number, mode')
      .eq('id', payment_id)
      .maybeSingle();
    if (payErr || !payment) throw Errors.invalidInput('payment not found');
    if (payment.user_id !== userId) throw Errors.forbidden();

    /* ── Replay safety ───────────────────────────────────────────────────── */
    if (payment.aggregate_status === 'completed' || payment.status === 'sent') {
      return jsonResponse(await loadFullPayment(admin, payment_id), 200, cors, requestId);
    }
    if (payment.aggregate_status === 'failed' && payment.status === 'cancelled') {
      throw Errors.conflict('payment was cancelled');
    }
    if (payment.aggregate_status === 'failed') {
      throw Errors.conflict('payment previously failed; create a new one');
    }
    // partial / processing → fall through and (re)attempt; idempotency keeps us safe.

    /* ── Load allocations ────────────────────────────────────────────────── */
    const { data: rawAllocs } = await admin
      .from('payment_allocations')
      .select('id, card_id, amount, status, credit_cards:card_id(bank_brand, last4, card_name)')
      .eq('payment_id', payment_id);
    const allocations = (rawAllocs ?? []) as unknown as LoadedAlloc[];
    if (allocations.length === 0) throw Errors.internal('no allocations');

    /* ── Mark transaction processing + every still-pending leg pending ──── */
    await admin
      .from('payment_transactions')
      .update({ status: 'processing', aggregate_status: 'processing' })
      .eq('id', payment_id);

    /* ── Build payout legs and call the rail ─────────────────────────────── */
    const rail = selectRail();
    const legs: PayoutLeg[] = allocations
      .filter((a) => a.status === 'pending') // only fire pending legs; submitted ones are in flight
      .map((a) => ({
        cardId: a.card_id,
        cardBrand: a.credit_cards?.bank_brand ?? 'Unknown',
        last4: a.credit_cards?.last4 ?? '0000',
        amountCents: Math.round(Number(a.amount) * 100),
      }));

    let initiateResult;
    try {
      initiateResult = await rail.initiatePayout({
        idempotencyKey,
        paymentId: payment_id,
        padAgreementId: payment.pad_agreement_id,
        legs,
      });
    } catch (railErr) {
      // Rail rejected outright — mark every pending leg failed, set aggregate failed.
      const reason = (railErr as Error).message ?? 'rail rejected payout';
      await admin
        .from('payment_allocations')
        .update({ status: 'failed', failed_reason: reason })
        .eq('payment_id', payment_id)
        .eq('status', 'pending');
      await admin
        .from('payment_transactions')
        .update({ status: 'failed', aggregate_status: 'failed', confirmed_at: new Date().toISOString() })
        .eq('id', payment_id);
      await audit(admin, {
        user_id: userId,
        actor: 'edge_function',
        action: 'payment.failed',
        target_type: 'payment_transaction',
        target_id: payment_id,
        metadata: { request_id: requestId, reason, rail: rail.name },
      });
      throw Errors.upstream(`payment rail rejected: ${reason}`);
    }

    /* ── Persist per-leg status from the rail's response ─────────────────── */
    for (const ls of initiateResult.legStatuses) {
      const a = allocations.find((x) => x.card_id === ls.cardId);
      if (!a) continue;
      await admin
        .from('payment_allocations')
        .update({
          status: ls.status,
          rail_reference: ls.railLegRef ?? null,
          failed_reason: ls.failedReason ?? null,
          // Keep legacy vopay_leg_ref populated for back-compat with old screens.
          vopay_leg_ref: ls.railLegRef ?? null,
        })
        .eq('id', a.id);
    }

    /* ── MockRail-only inline auto-confirm (closed-beta convenience) ─────── */
    if (RAIL_AUTO_CONFIRM && rail.name === 'mock') {
      // Simulate the webhook arriving immediately — flip every 'submitted' leg
      // to 'confirmed' so the success screen renders end-to-end.
      const submittedIds = initiateResult.legStatuses
        .filter((l) => l.status === 'submitted')
        .map((l) => allocations.find((a) => a.card_id === l.cardId)?.id)
        .filter(Boolean) as string[];
      if (submittedIds.length > 0) {
        await admin
          .from('payment_allocations')
          .update({ status: 'confirmed' })
          .in('id', submittedIds);
      }
    }

    /* ── Compute aggregate and finalise transaction row ──────────────────── */
    const { data: finalLegs } = await admin
      .from('payment_allocations')
      .select('status')
      .eq('payment_id', payment_id);
    const aggregate = deriveAggregate((finalLegs ?? []).map((l) => l.status as LegStatus));

    const txStatus =
      aggregate === 'completed' ? 'sent' :
      aggregate === 'failed' ? 'failed' :
      aggregate === 'partial' ? 'partial' :
      'processing';

    await admin
      .from('payment_transactions')
      .update({
        status: txStatus,
        aggregate_status: aggregate,
        vopay_ref: initiateResult.railPayoutId,
        rail_reference: initiateResult.railPayoutId,
        sent_at: aggregate === 'completed' ? new Date().toISOString() : null,
        confirmed_at: aggregate !== 'processing' ? new Date().toISOString() : null,
      } as Record<string, unknown>)
      .eq('id', payment_id);

    /* ── KLAR Coins reward (only on full success) ────────────────────────── */
    if (aggregate === 'completed') {
      const totalAmount = Number(payment.total_amount ?? 0);
      const coinsCents = Math.min(5000, Math.round(totalAmount * 100 * 0.01)); // 1% capped at $50
      await admin.from('velocoins_ledger').insert({
        user_id: userId,
        amount: coinsCents / 100,
        reason: payment.mode === 'full' ? 'pay_in_full' : 'smart_split_used',
        reference_id: payment_id,
      });
    }

    /* ── Audit ───────────────────────────────────────────────────────────── */
    await audit(admin, {
      user_id: userId,
      actor: 'edge_function',
      action: `payment.${aggregate}`,
      target_type: 'payment_transaction',
      target_id: payment_id,
      metadata: {
        request_id: requestId,
        reference_number: payment.reference_number,
        rail: rail.name,
        rail_payout_id: initiateResult.railPayoutId,
        leg_count: allocations.length,
        aggregate,
      },
    });
    structuredLog('info', requestId, {
      msg: 'payment executed',
      payment_id,
      reference: payment.reference_number,
      rail: rail.name,
      aggregate,
    });

    return jsonResponse(await loadFullPayment(admin, payment_id), 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

/* =============================================================
 * Helpers
 * ============================================================= */

function deriveAggregate(legs: LegStatus[]): 'processing' | 'partial' | 'completed' | 'failed' {
  if (legs.length === 0) return 'processing';
  const inFlight = legs.filter((s) => s === 'pending' || s === 'submitted').length;
  const confirmed = legs.filter((s) => s === 'confirmed').length;
  const terminallyFailed = legs.filter((s) => s === 'failed' || s === 'timeout').length;

  if (inFlight > 0) return 'processing';
  if (confirmed === legs.length) return 'completed';
  if (terminallyFailed === legs.length) return 'failed';
  return 'partial';
}

async function loadFullPayment(
  admin: ReturnType<typeof createClient>,
  payment_id: string,
) {
  const { data: payment } = await admin
    .from('payment_transactions')
    .select(
      'id, status, aggregate_status, total_amount, fee, vopay_ref, rail_reference, sent_at, score_impact, reference_number, mode',
    )
    .eq('id', payment_id)
    .single();
  const { data: allocations } = await admin
    .from('payment_allocations')
    .select(
      'card_id, amount, status, rail_reference, vopay_leg_ref, failed_reason, credit_cards:card_id(bank_brand, last4, card_name)',
    )
    .eq('payment_id', payment_id);
  return { payment: { ...payment, allocations: allocations ?? [] } };
}
