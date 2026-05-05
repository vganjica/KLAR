// POST /functions/v1/bank-connect-init
//
// Vendor-agnostic bank-connect initialization. Today: Plaid. The PROVIDER
// env var (`plaid` | `flinks`) decides which API gets called. Both produce
// a single `{ token, provider }` shape so the mobile component is one code
// path regardless of vendor.
//
// Plaid path:
//   1. Caller authenticates via JWT
//   2. Server calls /link/token/create with country_codes: [CA]
//      and products: [auth, transactions, identity]
//   3. Returns { token: <link_token>, provider: 'plaid' }
//
// Auth:    Required (JWT).
// Body:    {} (none — user identified via JWT).
// Returns: { token: string, provider: 'plaid' | 'flinks' }
//
// Sensitive: PLAID_CLIENT_ID + PLAID_SECRET must be set as Supabase secrets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit } from '../_shared/audit.ts';
import { logger } from '../_shared/logger.ts';
import { checkUserRateLimits, FlinksIngestRules } from '../_shared/rate-limit.ts';
import { flinksConfigured, FLINKS_IFRAME_BASE_FULL, getAuthorizeToken } from '../_shared/flinks.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const PROVIDER = (Deno.env.get('BANK_CONNECT_PROVIDER') ?? 'plaid').toLowerCase();
const PLAID_ENV = Deno.env.get('PLAID_ENV') ?? 'sandbox';   // sandbox | development | production
const PLAID_CLIENT_ID = Deno.env.get('PLAID_CLIENT_ID') ?? '';
const PLAID_SECRET = Deno.env.get('PLAID_SECRET') ?? '';

const PLAID_HOST: Record<string, string> = {
  sandbox:     'https://sandbox.plaid.com',
  development: 'https://development.plaid.com',
  production:  'https://production.plaid.com',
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

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    // Rate limit — same rules as Flinks ingest.
    await checkUserRateLimits(admin, FlinksIngestRules, userId);

    if (PROVIDER === 'plaid') {
      if (!PLAID_CLIENT_ID || !PLAID_SECRET) {
        throw Errors.internal('plaid credentials not configured');
      }

      const host = PLAID_HOST[PLAID_ENV] ?? PLAID_HOST.sandbox;
      const res = await fetch(`${host}/link/token/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: PLAID_CLIENT_ID,
          secret: PLAID_SECRET,
          user: { client_user_id: userId },
          client_name: 'KLAR',
          products: ['auth', 'transactions', 'identity'],
          country_codes: ['CA'],
          language: 'en',
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        logger.error('plaid link/token/create failed', { status: res.status, body });
        throw Errors.internal(`plaid: ${res.status}`);
      }

      const data = await res.json();
      const token = data.link_token;
      if (!token) throw Errors.internal('plaid did not return a link_token');

      await audit(admin, {
        user_id: userId,
        actor: 'user',
        action: 'bank_connect.initiated',
        target_type: 'profile',
        target_id: userId,
        metadata: { request_id: requestId, provider: 'plaid', env: PLAID_ENV },
      });

      return jsonResponse({ token, provider: 'plaid' }, 200, cors, requestId);
    }

    if (PROVIDER === 'flinks') {
      if (!flinksConfigured() || !FLINKS_IFRAME_BASE_FULL) {
        throw Errors.internal('flinks not configured');
      }

      // Mint a 30-min Authorize Token so the iframe can call Flinks API on
      // the user's behalf without exposing our static SECRET_KEY.
      const authorizeToken = await getAuthorizeToken(true);

      // Build Connect iframe URL with authorizeToken — required for the
      // iframe's own API calls (institution auth, MFA, account fetch).
      const params = new URLSearchParams({
        authorizeToken,
        demo: Deno.env.get('FLINKS_DEMO') ?? 'true',
        redirectUrl: Deno.env.get('FLINKS_REDIRECT') ?? 'klar://flinks/callback',
        consentEnable: 'true',
        backgroundColor: '06080E',
        foregroundColor1: 'C9AB72',
      });
      const iframeUrl = `${FLINKS_IFRAME_BASE_FULL}/v2/?${params.toString()}`;

      await audit(admin, {
        user_id: userId,
        actor: 'user',
        action: 'bank_connect.initiated',
        target_type: 'profile',
        target_id: userId,
        metadata: { request_id: requestId, provider: 'flinks' },
      });

      return jsonResponse({ token: iframeUrl, provider: 'flinks' }, 200, cors, requestId);
    }

    throw Errors.internal(`unsupported BANK_CONNECT_PROVIDER: ${PROVIDER}`);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
