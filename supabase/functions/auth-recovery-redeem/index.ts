// POST /functions/v1/auth-recovery-redeem
//
// Companion to auth-recovery-codes-generate. Verifies a single-use recovery
// code, marks it used, and returns ok=true so the calling support flow can
// proceed (typically: phone change after SIM-swap or device loss).
//
// Body:    { code: string }   // accepts XXXX-XXXX (with or without dash) + case-insensitive
// Returns: { ok: true, codes_remaining: number }
//
// Auth: requires a valid JWT — recovery codes alone don't unlock the account;
// they're a *second factor* for support actions like phone change. The phone
// reset flow is itself protected by a separate identity verification path.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit } from '../_shared/audit.ts';
import { logger } from '../_shared/logger.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RECOVERY_HASH_SALT = Deno.env.get('RECOVERY_HASH_SALT') ?? 'klar-recovery-salt-rotate-me';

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
    const raw = String(body?.code ?? '').trim().toUpperCase().replace(/-/g, '');
    if (raw.length < 8) throw Errors.invalidInput('code too short');
    if (raw.length > 16) throw Errors.invalidInput('code too long');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    const codeHash = await hashCode(raw, userId);

    // Look up an unused row matching this hash for this user.
    const { data: row } = await admin
      .from('recovery_codes')
      .select('id')
      .eq('user_id', userId)
      .eq('code_hash', codeHash)
      .is('used_at', null)
      .maybeSingle();

    if (!row) {
      // Audit the failed attempt regardless — useful for fraud detection.
      await audit(admin, {
        user_id: userId,
        actor: 'user',
        action: 'recovery_code.redeem_failed',
        target_type: 'profile',
        target_id: userId,
        metadata: { request_id: requestId },
      });
      throw Errors.invalidInput('recovery code not recognised or already used');
    }

    // Atomic mark-used; if another request raced us, only one succeeds.
    const { data: updated, error: updErr } = await admin
      .from('recovery_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('used_at', null)
      .select('id')
      .maybeSingle();

    if (updErr || !updated) {
      // Race lost — code was used by a concurrent request. Reject as if invalid.
      throw Errors.invalidInput('recovery code already used');
    }

    const { count: remaining } = await admin
      .from('recovery_codes')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('used_at', null);

    await audit(admin, {
      user_id: userId,
      actor: 'user',
      action: 'recovery_code.used',
      target_type: 'profile',
      target_id: userId,
      metadata: { request_id: requestId, codes_remaining: remaining ?? 0 },
    });

    logger.info('recovery code redeemed', {
      request_id: requestId,
      user_id: userId,
      codes_remaining: remaining ?? 0,
    });

    return jsonResponse(
      { ok: true, codes_remaining: remaining ?? 0 },
      200,
      cors,
      requestId,
    );
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

async function hashCode(code: string, userId: string): Promise<string> {
  const data = new TextEncoder().encode(`${RECOVERY_HASH_SALT}:${userId}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
