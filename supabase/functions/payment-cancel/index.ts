// POST /functions/v1/payment-cancel
//
// Closes PRODUCT_AUDIT.md tier 1.6 (no payment cancellation path between init
// and execute). Allows a user to back out *before* any leg has been submitted
// to the rail. Once a leg is submitted (status='submitted' or beyond), cancel
// is no longer safe — those funds may already be in flight at the bank.
//
// Body:    { payment_id: uuid }
// Headers: Idempotency-Key (required — accepts the original init key for replay)
// Returns: { payment: { id, aggregate_status, cancelled_at } }
//
// Reject conditions:
//   • payment not found / not owned by caller       → 403/404
//   • payment.aggregate_status not in {processing}   → 409
//   • any leg has status ∈ {submitted, confirmed}    → 409 — too late to cancel

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';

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
    if (!UUID_RE.test(payment_id)) throw Errors.invalidInput('invalid payment_id');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    /* ── Load payment + verify ownership ─────────────────────────────────── */
    const { data: payment, error: payErr } = await admin
      .from('payment_transactions')
      .select('id, user_id, status, aggregate_status, reference_number')
      .eq('id', payment_id)
      .maybeSingle();
    if (payErr || !payment) throw Errors.invalidInput('payment not found');
    if (payment.user_id !== userId) throw Errors.forbidden();

    /* ── Replay safety: if already cancelled, return current state ───────── */
    if (payment.aggregate_status === 'failed' && payment.status === 'cancelled') {
      return jsonResponse(
        { payment: { id: payment.id, aggregate_status: 'failed', cancelled_at: null, replayed: true } },
        200,
        cors,
        requestId,
      );
    }

    /* ── State guard: only cancellable while no leg has been submitted ───── */
    if (!['pending_confirm', 'processing'].includes(payment.status)) {
      throw Errors.conflict(`payment cannot be cancelled in status '${payment.status}'`);
    }

    const { data: legs } = await admin
      .from('payment_allocations')
      .select('id, status')
      .eq('payment_id', payment_id);

    const tooLate = (legs ?? []).some((l) =>
      ['submitted', 'confirmed'].includes(l.status),
    );
    if (tooLate) {
      throw Errors.conflict(
        'one or more legs already submitted to the rail; cancel is no longer safe',
      );
    }

    /* ── Apply cancellation ──────────────────────────────────────────────── */
    const cancelledAt = new Date().toISOString();
    await admin
      .from('payment_allocations')
      .update({ status: 'failed', failed_reason: 'cancelled by user' })
      .eq('payment_id', payment_id)
      .eq('status', 'pending');

    await admin
      .from('payment_transactions')
      .update({
        status: 'cancelled',
        aggregate_status: 'failed',
        confirmed_at: cancelledAt,
      })
      .eq('id', payment_id);

    await audit(admin, {
      user_id: userId,
      actor: 'user',
      action: 'payment.cancel',
      target_type: 'payment_transaction',
      target_id: payment.id,
      metadata: {
        request_id: requestId,
        reference_number: payment.reference_number,
        idempotency_key: idempotencyKey,
      },
    });
    structuredLog('info', requestId, {
      msg: 'payment cancelled',
      payment_id,
      reference: payment.reference_number,
    });

    return jsonResponse(
      {
        payment: {
          id: payment.id,
          aggregate_status: 'failed',
          cancelled_at: cancelledAt,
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
