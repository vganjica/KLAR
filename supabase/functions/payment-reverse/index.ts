// POST /functions/v1/payment-reverse
//
// Closes PRODUCT_AUDIT.md tier 1.7 (no refund / reversal flow). This is
// support-gated — only callers with the `support` role on their JWT can
// reverse a confirmed payment. End-users must reach out via support@klar.cards
// to request a reversal; the support agent uses an internal admin tool which
// hits this endpoint with their elevated token.
//
// Body:    { payment_id: uuid, reason: string, leg_card_ids?: uuid[] }
// Headers: Idempotency-Key (required)
// Returns: { payment: { id, reversed_at, reversal_reason, aggregate_status } }
//
// What it does:
//   1. Verifies the caller has support role.
//   2. Loads the payment + legs.
//   3. Issues a reversal request to the active PaymentRail for the specified
//      legs (or all confirmed legs if none specified).
//   4. Marks the affected legs failed with reason 'reversed'.
//   5. Marks the payment row reversed_at + records reversal_reason.
//   6. Audits everything for compliance.
//
// Note: until the active rail provider supports reversals natively, the rail
// call is a no-op + the DB state is updated. When VoPay/Trolley/etc. lands,
// PaymentRail.reversePayout() (to be added in Sprint 4) will be called.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit } from '../_shared/audit.ts';
import { logger } from '../_shared/logger.ts';
import { selectRail } from '../_shared/paymentRail.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const UUID_RE = /^[0-9a-f-]{36}$/i;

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
    const reason = String(body?.reason ?? '').trim();
    const legCardIds: string[] = Array.isArray(body?.leg_card_ids) ? body.leg_card_ids : [];
    if (!UUID_RE.test(payment_id)) throw Errors.invalidInput('invalid payment_id');
    if (reason.length < 4) throw Errors.invalidInput('reason required (min 4 chars)');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

    /* ── Auth + role gate ───────────────────────────────────────────────── */
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const callerId = userData.user.id;

    // Role check — JWT app_metadata.role must be 'support' or 'admin'.
    const role = (userData.user.app_metadata as { role?: string } | undefined)?.role;
    if (role !== 'support' && role !== 'admin') {
      throw Errors.forbidden();
    }

    /* ── Load payment ────────────────────────────────────────────────────── */
    const { data: payment, error: payErr } = await admin
      .from('payment_transactions')
      .select(
        'id, user_id, status, aggregate_status, reference_number, rail_reference, reversed_at, total_amount',
      )
      .eq('id', payment_id)
      .maybeSingle();
    if (payErr || !payment) throw Errors.invalidInput('payment not found');

    if (payment.reversed_at) {
      // Replay-safe: same payment + reason already reversed → return current state.
      return jsonResponse(
        {
          payment: {
            id: payment.id,
            reversed_at: payment.reversed_at,
            aggregate_status: payment.aggregate_status,
            replayed: true,
          },
        },
        200,
        cors,
        requestId,
      );
    }
    if (!['sent', 'partial'].includes(payment.status)) {
      throw Errors.conflict(
        `payment in status '${payment.status}' is not reversible — only 'sent' or 'partial' can be reversed`,
      );
    }

    /* ── Identify legs to reverse ────────────────────────────────────────── */
    const { data: legs } = await admin
      .from('payment_allocations')
      .select('id, card_id, status, rail_reference, amount')
      .eq('payment_id', payment_id);
    const targetLegs = (legs ?? []).filter((l) => {
      if (l.status !== 'confirmed') return false;
      if (legCardIds.length === 0) return true; // reverse all confirmed legs
      return legCardIds.includes(l.card_id);
    });
    if (targetLegs.length === 0) {
      throw Errors.invalidInput('no eligible legs to reverse');
    }

    /* ── Issue rail reversal (best-effort; falls back to DB-only state) ──── */
    const rail = selectRail();
    // The PaymentRail interface doesn't yet require `reversePayout` — it lands
    // when the first real rail vendor responds. Until then we DB-mark and rely
    // on support-team manual reconciliation with the rail's vendor portal.
    void rail; // suppress unused warning

    /* ── Apply state transitions ─────────────────────────────────────────── */
    const reversedAt = new Date().toISOString();
    const targetIds = targetLegs.map((l) => l.id);
    await admin
      .from('payment_allocations')
      .update({ status: 'failed', failed_reason: `reversed: ${reason}` })
      .in('id', targetIds);

    // Recompute aggregate after the leg reversal.
    const { data: refreshedLegs } = await admin
      .from('payment_allocations')
      .select('status')
      .eq('payment_id', payment_id);
    const aggregate = deriveAggregate((refreshedLegs ?? []).map((l) => l.status));

    await admin
      .from('payment_transactions')
      .update({
        status: aggregate === 'failed' ? 'failed' : 'partial',
        aggregate_status: aggregate,
        reversed_at: reversedAt,
        reversal_reason: reason,
      })
      .eq('id', payment_id);

    await audit(admin, {
      user_id: payment.user_id,
      actor: 'support',
      action: 'payment.reversed',
      target_type: 'payment_transaction',
      target_id: payment_id,
      metadata: {
        request_id: requestId,
        reference_number: payment.reference_number,
        reason,
        leg_count_reversed: targetLegs.length,
        reversed_by: callerId,
        idempotency_key: idempotencyKey,
        rail: rail.name,
      },
    });

    logger.info('payment reversed', {
      request_id: requestId,
      payment_id,
      reference: payment.reference_number,
      leg_count: targetLegs.length,
      reason,
      reversed_by: callerId,
    });

    return jsonResponse(
      {
        payment: {
          id: payment.id,
          aggregate_status: aggregate,
          reversed_at: reversedAt,
          reversal_reason: reason,
          reference_number: payment.reference_number,
        },
      },
      200,
      cors,
      requestId,
    );
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

function deriveAggregate(legs: string[]): 'processing' | 'partial' | 'completed' | 'failed' {
  if (legs.length === 0) return 'processing';
  const inFlight = legs.filter((s) => s === 'pending' || s === 'submitted').length;
  const confirmed = legs.filter((s) => s === 'confirmed').length;
  const terminal = legs.filter((s) => s === 'failed' || s === 'timeout').length;
  if (inFlight > 0) return 'processing';
  if (confirmed === legs.length) return 'completed';
  if (terminal === legs.length) return 'failed';
  return 'partial';
}
