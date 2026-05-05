// POST /functions/v1/auth-otp-verify
// Body: { phone: "+1XXXXXXXXXX", code: "123456" }
// Returns: { session: { access_token, refresh_token, ... }, profile_exists: bool }
//
// Hardening over a direct supabase.auth.verifyOtp from the client:
//   - lockout after 5 failed verifies in 15 min (per phone)
//   - failed verifies recorded → drives the lockout view
//   - audit trail on success AND failure
//   - profile row is upserted server-side under service role (safer than trusting client)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { isLockedOut, recordAttempt, sha256Hex } from '../_shared/rate-limit.ts';
import { audit, clientIp, structuredLog } from '../_shared/audit.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const E164_NA = /^\+1[2-9]\d{9}$/;
const CODE_RE = /^\d{6}$/;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');

    const body = await req.json().catch(() => ({}));
    const phone = String(body?.phone ?? '').trim();
    const code = String(body?.code ?? '').trim();

    if (!E164_NA.test(phone)) throw Errors.invalidInput('Invalid phone');
    if (!CODE_RE.test(code)) throw Errors.invalidInput('Invalid code');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const ip = clientIp(req);
    const phone_hash = await sha256Hex(phone);
    const ip_hash = ip ? await sha256Hex(ip) : null;
    const ua = req.headers.get('user-agent');

    if (await isLockedOut(admin, phone_hash)) {
      throw Errors.lockedOut();
    }

    const { data, error } = await admin.auth.verifyOtp({ phone, token: code, type: 'sms' });

    if (error || !data.session || !data.user) {
      await recordAttempt(admin, {
        phone_hash, ip_hash, kind: 'otp_verify_fail', request_id: requestId, user_agent: ua,
      });
      await audit(admin, {
        user_id: null, actor: 'edge_function', action: 'auth.otp.verify_fail',
        metadata: { request_id: requestId, phone_hash, reason: error?.message ?? 'no session' },
        ip_addr: ip, user_agent: ua,
      });
      structuredLog('warn', requestId, { msg: 'otp verify failed', phone_hash });
      throw Errors.unauthorized();
    }

    const userId = data.user.id;

    // Upsert profile row — keeps profiles in sync with auth.users on first verify.
    // Idempotent; safe to call every login.
    const { data: existing } = await admin.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (!existing) {
      await admin.from('profiles').insert({
        id: userId, phone, pipeda_consent_at: new Date().toISOString(),
      });
    }

    await recordAttempt(admin, {
      phone_hash, ip_hash, kind: 'otp_verify_ok', request_id: requestId, user_agent: ua,
    });
    await audit(admin, {
      user_id: userId, actor: 'edge_function', action: 'auth.otp.verify_ok',
      metadata: { request_id: requestId }, ip_addr: ip, user_agent: ua,
    });
    structuredLog('info', requestId, { msg: 'otp verified', user_id: userId });

    return jsonResponse(
      { session: data.session, profile_exists: !!existing },
      200,
      cors,
      requestId,
    );
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
