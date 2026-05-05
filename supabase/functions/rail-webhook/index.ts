// POST /functions/v1/rail-webhook
//
// Closes PRODUCT_AUDIT.md tier 5.1 (no rail webhook receiver — payments
// marked sent optimistically). Vendor-agnostic — calls the active
// PaymentRail's signature verifier so the same endpoint accepts callbacks
// from MockRail (closed-beta), VoPay, Trolley, Berkeley, etc.
//
// Flow:
//   1. Verify signature via the active rail.
//   2. INSERT into rail_webhook_events with ON CONFLICT DO NOTHING (dedup
//      on (rail, rail_event_id) — multiple deliveries are common with
//      retries).
//   3. Find the payment_allocations row(s) by rail_reference and update
//      per-leg status.
//   4. Recompute aggregate_status.
//   5. If aggregate flips to completed, mint KLAR Coins (idempotent on
//      reference_id).
//   6. Return 200 always once the event is recorded — failures are retried
//      by the rail on non-200, and we want the outer event in the durable
//      table even if downstream processing has issues.
//
// Body shape varies by rail; see selectRail().verifyWebhookSignature for the
// per-rail mapping. The minimal contract every rail must produce:
//   {
//     event_id: string,                     // unique per event from the rail
//     rail_payout_id: string,               // correlates to payment_transactions.rail_reference
//     event_type: 'leg.confirmed' | 'leg.failed' | 'payout.completed' | 'payout.failed' | string,
//     leg: { card_id?: string, rail_leg_ref?: string, status: 'confirmed' | 'failed' | 'timeout', failed_reason?: string }
//   }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';
import { selectRail, LegStatus } from '../_shared/paymentRail.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface MinimalWebhookBody {
  event_id?: string;
  rail_payout_id?: string;
  event_type?: string;
  leg?: {
    card_id?: string;
    rail_leg_ref?: string;
    status: LegStatus;
    failed_reason?: string;
  };
  // Vendors will pass through their entire native payload too — we store
  // it whole on rail_webhook_events.payload for forensics.
  [k: string]: unknown;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');

    const rawBody = await req.text();
    const headers: Record<string, string> = {};
    req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });

    /* ── Signature verification (rail-specific) ──────────────────────────── */
    const rail = selectRail();
    const sigOk = await rail.verifyWebhookSignature(rawBody, headers);
    if (!sigOk) {
      // Audit + reject. Rails should not retry on 401.
      structuredLog('warn', requestId, {
        msg: 'rail webhook signature mismatch',
        rail: rail.name,
        headers_seen: Object.keys(headers).join(','),
      });
      throw Errors.unauthorized();
    }

    const body = safeParse(rawBody) as MinimalWebhookBody;
    const eventId = String(body.event_id ?? '').trim();
    const railPayoutId = String(body.rail_payout_id ?? '').trim();
    const eventType = String(body.event_type ?? 'unknown').trim();
    if (!eventId) throw Errors.invalidInput('event_id required');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

    /* ── Look up the parent payment by rail_reference (best effort) ──────── */
    let paymentId: string | null = null;
    if (railPayoutId) {
      const { data: pmt } = await admin
        .from('payment_transactions')
        .select('id')
        .eq('rail_reference', railPayoutId)
        .maybeSingle();
      paymentId = pmt?.id ?? null;
    }

    /* ── Durable insert with dedup on (rail, event_id) ───────────────────── */
    const { error: insertErr } = await admin
      .from('rail_webhook_events')
      .insert({
        rail: rail.name,
        rail_event_id: eventId,
        rail_payout_id: railPayoutId || null,
        payment_id: paymentId,
        event_type: eventType,
        payload: body as Record<string, unknown>,
        signature_ok: true,
      });

    // Conflict = duplicate delivery; that's fine, return 200 so the rail stops retrying.
    if (insertErr && !String(insertErr.message ?? '').toLowerCase().includes('duplicate')) {
      structuredLog('error', requestId, {
        msg: 'webhook insert failed',
        error: String(insertErr.message ?? insertErr),
      });
      // Still return 200 — better to accept the event into rail's record-keeping than risk retry storms.
    }

    /* ── Apply leg state transition if the body describes one ────────────── */
    if (body.leg && paymentId) {
      const { card_id, rail_leg_ref, status, failed_reason } = body.leg;
      // Match by rail_leg_ref (preferred) or card_id within this payment.
      const matchCol = rail_leg_ref ? 'rail_reference' : 'card_id';
      const matchVal = rail_leg_ref ?? card_id;
      if (matchVal) {
        await admin
          .from('payment_allocations')
          .update({
            status,
            failed_reason: failed_reason ?? null,
          })
          .eq('payment_id', paymentId)
          .eq(matchCol, matchVal);
      }
    }

    /* ── Recompute aggregate_status from current legs ────────────────────── */
    if (paymentId) {
      const { data: legs } = await admin
        .from('payment_allocations')
        .select('status')
        .eq('payment_id', paymentId);
      const aggregate = deriveAggregate((legs ?? []).map((l) => l.status as LegStatus));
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
          sent_at: aggregate === 'completed' ? new Date().toISOString() : null,
          confirmed_at: aggregate !== 'processing' ? new Date().toISOString() : null,
        })
        .eq('id', paymentId);

      // Mint KLAR Coins on first transition to completed (idempotent on reference_id).
      if (aggregate === 'completed') {
        const { data: tx } = await admin
          .from('payment_transactions')
          .select('user_id, total_amount, mode, reference_number')
          .eq('id', paymentId)
          .single();
        if (tx) {
          // Idempotency: skip insert if a ledger entry for this payment already exists.
          const { data: existingCoins } = await admin
            .from('velocoins_ledger')
            .select('id')
            .eq('reference_id', paymentId)
            .maybeSingle();
          if (!existingCoins) {
            const totalAmount = Number(tx.total_amount ?? 0);
            const coinsCents = Math.min(5000, Math.round(totalAmount * 100 * 0.01));
            await admin.from('velocoins_ledger').insert({
              user_id: tx.user_id,
              amount: coinsCents / 100,
              reason: tx.mode === 'full' ? 'pay_in_full' : 'smart_split_used',
              reference_id: paymentId,
            });
          }
        }
      }

      // Audit + post-flight log.
      const { data: tx } = await admin
        .from('payment_transactions')
        .select('user_id, reference_number')
        .eq('id', paymentId)
        .single();
      if (tx) {
        await audit(admin, {
          user_id: tx.user_id,
          actor: 'edge_function',
          action: `payment.${aggregate}`,
          target_type: 'payment_transaction',
          target_id: paymentId,
          metadata: {
            request_id: requestId,
            reference_number: tx.reference_number,
            via: 'rail_webhook',
            rail: rail.name,
            event_type: eventType,
          },
        });
      }
    }

    /* ── Mark this event processed ───────────────────────────────────────── */
    await admin
      .from('rail_webhook_events')
      .update({ processed_at: new Date().toISOString() })
      .eq('rail', rail.name)
      .eq('rail_event_id', eventId);

    structuredLog('info', requestId, {
      msg: 'rail webhook processed',
      rail: rail.name,
      event_id: eventId,
      payment_id: paymentId,
      event_type: eventType,
    });

    return jsonResponse({ ok: true }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

function deriveAggregate(legs: LegStatus[]): 'processing' | 'partial' | 'completed' | 'failed' {
  if (legs.length === 0) return 'processing';
  const inFlight = legs.filter((s) => s === 'pending' || s === 'submitted').length;
  const confirmed = legs.filter((s) => s === 'confirmed').length;
  const terminal = legs.filter((s) => s === 'failed' || s === 'timeout').length;
  if (inFlight > 0) return 'processing';
  if (confirmed === legs.length) return 'completed';
  if (terminal === legs.length) return 'failed';
  return 'partial';
}

function safeParse(text: string): Record<string, unknown> {
  try { return JSON.parse(text); } catch { return {}; }
}
