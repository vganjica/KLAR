// POST /functions/v1/account-data-export
// Returns: { generated_at, profile, credit_cards, bank_accounts, payment_transactions,
//            velocoins_ledger, redemptions, ad_events, audit_log }
//
// PIPEDA right of access: returns ALL data we have on the user as a single
// JSON blob. Client downloads via Share API or saves to file.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');
    const auth = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!auth) throw Errors.unauthorized();

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    const [profile, cards, banks, payments, allocations, ledger, redemptions, adEvents, auditLog, loyalty, insights, notifications] = await Promise.all([
      admin.from('profiles').select('*').eq('id', userId).maybeSingle(),
      admin.from('credit_cards').select('*').eq('user_id', userId),
      admin.from('bank_accounts').select('*').eq('user_id', userId),
      admin.from('payment_transactions').select('*').eq('user_id', userId),
      admin.from('payment_allocations')
        .select('*, payment_transactions!inner(user_id)')
        .eq('payment_transactions.user_id', userId),
      admin.from('velocoins_ledger').select('*').eq('user_id', userId),
      admin.from('redemptions').select('*').eq('user_id', userId),
      admin.from('ad_events').select('*').eq('user_id', userId),
      admin.from('audit_log').select('*').eq('user_id', userId),
      admin.from('loyalty_accounts').select('*').eq('user_id', userId),
      admin.from('ai_insights').select('*').eq('user_id', userId),
      admin.from('notifications').select('*').eq('user_id', userId),
    ]);

    const exportPayload = {
      generated_at: new Date().toISOString(),
      generated_for: userId,
      data_categories: {
        profile: profile.data ?? null,
        credit_cards: cards.data ?? [],
        bank_accounts: banks.data ?? [],
        payment_transactions: payments.data ?? [],
        payment_allocations: allocations.data ?? [],
        velocoins_ledger: ledger.data ?? [],
        redemptions: redemptions.data ?? [],
        ad_events: adEvents.data ?? [],
        loyalty_accounts: loyalty.data ?? [],
        ai_insights: insights.data ?? [],
        notifications: notifications.data ?? [],
        audit_log: auditLog.data ?? [],
      },
      meta: {
        request_id: requestId,
        retention_policies: {
          auth_attempts_days: 90,
          bank_transactions_months: 12,
          ad_impressions_days: 180,
          idempotency_keys_hours: 24,
        },
        notes: 'This export contains all personally-identifying data KLAR holds about you. Encrypted Flinks login IDs are not included; they cannot be decrypted outside our infrastructure.',
      },
    };

    await audit(admin, {
      user_id: userId, actor: 'user',
      action: 'account.data_export',
      metadata: { request_id: requestId, categories: Object.keys(exportPayload.data_categories).length },
    });
    structuredLog('info', requestId, { msg: 'data export', user_id: userId });

    return jsonResponse(exportPayload, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
