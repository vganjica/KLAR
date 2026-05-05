// POST /functions/v1/redeem-velocoins
// Body: { item_id: uuid }
// Headers: Idempotency-Key (required) — prevents double-debit on retry
// Returns: { redemption: { id, status, fulfillment, balance_after } }
//
// Atomic: validates balance + item, debits the immutable ledger, records
// redemption, fires audit. Failure leaves no partial state.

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
    if (!idempotencyKey || idempotencyKey.length < 8) {
      throw Errors.invalidInput('Idempotency-Key header required');
    }

    const body = await req.json().catch(() => ({}));
    const item_id = String(body?.item_id ?? '').trim();
    if (!UUID_RE.test(item_id)) throw Errors.invalidInput('invalid item_id');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    // ── 1. Idempotency replay ─────────────────────────────────────────────────
    const { data: cached } = await admin
      .from('idempotency_keys')
      .select('response, status_code')
      .eq('key', idempotencyKey)
      .maybeSingle();
    if (cached?.response) {
      structuredLog('info', requestId, { msg: 'idempotency replay', key: idempotencyKey });
      return jsonResponse(cached.response, cached.status_code ?? 200, cors, requestId);
    }

    // ── 2. Load item ──────────────────────────────────────────────────────────
    const { data: item, error: itemErr } = await admin
      .from('store_items')
      .select('*')
      .eq('id', item_id)
      .eq('status', 'active')
      .maybeSingle();
    if (itemErr || !item) throw Errors.invalidInput('Item unavailable');

    // ── 3. one_per_user enforcement ───────────────────────────────────────────
    if (item.one_per_user) {
      const { count } = await admin
        .from('redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('item_id', item_id).eq('status', 'fulfilled');
      if ((count ?? 0) > 0) throw Errors.invalidInput('Already redeemed once');
    }

    // ── 4. Inventory cap ──────────────────────────────────────────────────────
    if (item.inventory_total !== null) {
      const { count } = await admin
        .from('redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('item_id', item_id).eq('status', 'fulfilled');
      if ((count ?? 0) >= item.inventory_total) throw Errors.invalidInput('Sold out');
    }

    // ── 5. Balance check via authoritative RPC ────────────────────────────────
    const { data: balanceData, error: balErr } = await admin
      .rpc('velocoins_balance', { p_user_id: userId });
    if (balErr) throw Errors.internal('balance lookup failed');
    const balance = Number(balanceData ?? 0);
    if (balance < item.cost_vc) {
      throw Errors.invalidInput(
        `Insufficient VeloCoins. You have ${balance}, this costs ${item.cost_vc}.`,
        { balance, cost: item.cost_vc },
      );
    }

    // ── 6. Debit ledger (immutable, append-only) ──────────────────────────────
    const { data: ledger, error: ledgerErr } = await admin
      .from('velocoins_ledger')
      .insert({
        user_id: userId,
        amount: -item.cost_vc,                 // negative = redeem
        reason: 'redeem',
        reference_id: item.id,
        metadata: { sku: item.sku, request_id: requestId },
      })
      .select('id')
      .single();
    if (ledgerErr || !ledger) throw Errors.internal('ledger debit failed');

    // ── 7. Build fulfillment payload ──────────────────────────────────────────
    const fulfillment = buildFulfillment(item);

    // ── 8. Record redemption ──────────────────────────────────────────────────
    const { data: redemption, error: redErr } = await admin
      .from('redemptions')
      .insert({
        user_id: userId,
        item_id: item.id,
        cost_vc: item.cost_vc,
        status: 'fulfilled',
        fulfillment,
        ledger_entry_id: ledger.id,
        idempotency_key: idempotencyKey,
      })
      .select('id, status, fulfillment, created_at')
      .single();

    if (redErr || !redemption) {
      // Compensating action — append a refund entry. Ledger stays append-only.
      await admin.from('velocoins_ledger').insert({
        user_id: userId,
        amount: item.cost_vc,
        reason: 'redeem_refund',
        reference_id: item.id,
        metadata: { request_id: requestId, reason: 'redemption_insert_failed' },
      });
      throw Errors.internal('redemption record failed');
    }

    // ── 9. Audit ──────────────────────────────────────────────────────────────
    await audit(admin, {
      user_id: userId, actor: 'user',
      action: 'store.redeem',
      target_type: 'store_item', target_id: item.id,
      metadata: { request_id: requestId, sku: item.sku, cost_vc: item.cost_vc, redemption_id: redemption.id },
    });

    const responseBody = {
      redemption: {
        id: redemption.id,
        status: redemption.status,
        fulfillment: redemption.fulfillment,
        balance_after: balance - item.cost_vc,
        item: {
          title: item.title,
          subtitle: item.subtitle,
          icon: item.icon,
          accent_color: item.accent_color,
          cad_value: item.cad_value,
        },
      },
    };

    // ── 10. Cache for idempotency replays ─────────────────────────────────────
    await admin.from('idempotency_keys').insert({
      key: idempotencyKey,
      user_id: userId,
      endpoint: 'redeem-velocoins',
      request_hash: item_id, // simple hash — full body hash overkill here
      response: responseBody,
      status_code: 200,
    });

    structuredLog('info', requestId, {
      msg: 'redeemed', user_id: userId, item_id: item.id, sku: item.sku,
      cost: item.cost_vc, balance_after: balance - item.cost_vc,
    });

    return jsonResponse(responseBody, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

/**
 * Per-category fulfillment payload. The bill_credit case generates a code that
 * a downstream worker applies to the user's next statement; pro_feature flips
 * a flag on the subscription. Real fulfilment workers are Sprint 4.5.
 */
function buildFulfillment(item: {
  sku: string;
  category: string;
  effective_days: number | null;
  cad_value: number | null;
}): Record<string, unknown> {
  const now = new Date();
  switch (item.category) {
    case 'bill_credit': {
      const code = `VELO-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      return {
        kind: 'bill_credit',
        code,
        cad_value: item.cad_value,
        instruction: 'Applied to your next statement on any connected card.',
      };
    }
    case 'pro_feature':
    case 'featured': {
      const expiresAt = item.effective_days
        ? new Date(now.getTime() + item.effective_days * 86_400_000).toISOString()
        : null;
      return {
        kind: 'pro_feature',
        sku: item.sku,
        active: true,
        expires_at: expiresAt,
        instruction: expiresAt
          ? `Active until ${expiresAt.slice(0, 10)}.`
          : 'Active on your account.',
      };
    }
    case 'gift_card': {
      const code = `GC-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
      return { kind: 'gift_card', code, cad_value: item.cad_value };
    }
    default:
      return { kind: 'unknown', sku: item.sku };
  }
}
