// POST /functions/v1/auth-otp-send
// Body: { phone: "+1XXXXXXXXXX" }
// Returns: 204 on success (always — no enumeration). Errors only for rate-limit / invalid format.
//
// What this does that signInWithOtp from the client does not:
//   - sliding-window rate limits (per-phone + per-IP)
//   - phone format validation (E.164 + Canadian/US prefix)
//   - audit trail (auth_attempts + audit_log)
//   - structured logging with request-id correlation
//   - constant-time response shape — attacker can't tell if number exists

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { OtpSendRules, checkRateLimits, recordAttempt, sha256Hex } from '../_shared/rate-limit.ts';
import { audit, clientIp, structuredLog } from '../_shared/audit.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const E164_NA = /^\+1[2-9]\d{9}$/; // North American Numbering Plan, valid area code

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');

    const body = await req.json().catch(() => ({}));
    const phone = String(body?.phone ?? '').trim();

    if (!E164_NA.test(phone)) {
      throw Errors.invalidInput('Phone must be a valid Canadian/US number in E.164 format');
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const ip = clientIp(req);
    const phone_hash = await sha256Hex(phone);
    const ip_hash = ip ? await sha256Hex(ip) : null;
    const ua = req.headers.get('user-agent');

    await checkRateLimits(admin, OtpSendRules, { phone_hash, ip_hash });

    // Supabase Auth handles Twilio dispatch + 6-digit code generation + 60s code TTL.
    // We use the admin API rather than the public anon API so abuse must come through us.
    const { error } = await admin.auth.signInWithOtp({
      phone,
      options: { channel: 'sms' },
    });

    // Always record the attempt regardless of success — that's what the rate limit reads.
    await recordAttempt(admin, {
      phone_hash,
      ip_hash,
      kind: 'otp_send',
      request_id: requestId,
      user_agent: ua,
    });

    if (error) {
      structuredLog('error', requestId, { msg: 'twilio dispatch failed', err: error.message });
      // Surface a generic upstream error — never echo Twilio internals.
      throw Errors.upstream('Could not send code. Try again shortly.');
    }

    await audit(admin, {
      user_id: null,
      actor: 'edge_function',
      action: 'auth.otp.send',
      metadata: { request_id: requestId, phone_hash },
      ip_addr: ip,
      user_agent: ua,
    });

    structuredLog('info', requestId, { msg: 'otp sent', phone_hash });

    return jsonResponse({ ok: true }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
