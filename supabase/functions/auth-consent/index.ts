// POST /functions/v1/auth-consent
//
// Records the user's consent timestamps from the consent screen. Closes
// PRODUCT_AUDIT.md tier 3.1/3.2 (PIPEDA + CASL kept separate, each with its
// own timestamp + audit row).
//
// Body: { pipeda_accepted, payment_authorization_accepted, marketing_consent }
// Returns: { profile: { pipeda_consent_at, payment_authorization_accepted_at, marketing_consent_at } }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit } from '../_shared/audit.ts';
import { logger } from '../_shared/logger.ts';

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

    const body = await req.json().catch(() => ({}));
    const pipeda = !!body?.pipeda_accepted;
    const paymentAuth = !!body?.payment_authorization_accepted;
    const marketing = !!body?.marketing_consent;

    if (!pipeda) throw Errors.invalidInput('pipeda_accepted is required');
    if (!paymentAuth) throw Errors.invalidInput('payment_authorization_accepted is required');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    const now = new Date().toISOString();

    // Look up which consents are already recorded so audit only fires on new grants.
    const { data: existing } = await admin
      .from('profiles')
      .select('pipeda_consent_at, payment_authorization_accepted_at, marketing_consent_at')
      .eq('id', userId)
      .maybeSingle();

    // Update only the columns that need to change. Marketing is settable to
    // either true (now) or false (cleared) — opt-in / opt-out symmetric.
    const update: Record<string, string | null> = {};
    if (!existing?.pipeda_consent_at) update.pipeda_consent_at = now;
    if (!existing?.payment_authorization_accepted_at) update.payment_authorization_accepted_at = now;
    update.marketing_consent_at = marketing ? now : null;

    const { error: upErr, data: profile } = await admin
      .from('profiles')
      .update(update)
      .eq('id', userId)
      .select('pipeda_consent_at, payment_authorization_accepted_at, marketing_consent_at')
      .single();
    if (upErr || !profile) throw Errors.internal('consent persist failed');

    // Audit each new grant separately.
    if (!existing?.pipeda_consent_at) {
      await audit(admin, {
        user_id: userId, actor: 'user', action: 'consent.pipeda.granted',
        target_type: 'profile', target_id: userId,
        metadata: { request_id: requestId },
      });
    }
    if (!existing?.payment_authorization_accepted_at) {
      await audit(admin, {
        user_id: userId, actor: 'user', action: 'consent.payment_authorization.granted',
        target_type: 'profile', target_id: userId,
        metadata: { request_id: requestId },
      });
    }
    if (marketing && !existing?.marketing_consent_at) {
      await audit(admin, {
        user_id: userId, actor: 'user', action: 'consent.casl.granted',
        target_type: 'profile', target_id: userId,
        metadata: { request_id: requestId },
      });
    } else if (!marketing && existing?.marketing_consent_at) {
      await audit(admin, {
        user_id: userId, actor: 'user', action: 'consent.casl.revoked',
        target_type: 'profile', target_id: userId,
        metadata: { request_id: requestId },
      });
    }

    logger.info('consent recorded', {
      request_id: requestId,
      user_id: userId,
      pipeda: !!profile.pipeda_consent_at,
      payment_auth: !!profile.payment_authorization_accepted_at,
      casl: !!profile.marketing_consent_at,
    });

    return jsonResponse({ profile }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
