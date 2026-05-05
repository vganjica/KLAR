// POST /functions/v1/account-delete
// Body: { confirm: "DELETE", reason?: string }
// Returns: { ok, deletion_scheduled_at, hard_delete_at }
//
// PIPEDA right of erasure — soft-delete with 30-day grace window so the user
// can change their mind. Hard delete (cascade) runs via pg_cron.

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

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== 'DELETE') {
      throw Errors.invalidInput('Must confirm deletion by passing { "confirm": "DELETE" }');
    }
    const reason = String(body?.reason ?? '').slice(0, 200);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    const now = new Date();
    const hardDeleteAt = new Date(now.getTime() + 30 * 86400_000);

    // Block re-flag if already requested
    const { data: existing } = await admin
      .from('profiles')
      .select('deletion_requested_at')
      .eq('id', userId)
      .maybeSingle();
    if (existing?.deletion_requested_at) {
      return jsonResponse({
        ok: true,
        deletion_scheduled_at: existing.deletion_requested_at,
        hard_delete_at: new Date(new Date(existing.deletion_requested_at).getTime() + 30 * 86400_000).toISOString(),
        already_scheduled: true,
      }, 200, cors, requestId);
    }

    const { error: updErr } = await admin
      .from('profiles')
      .update({ deletion_requested_at: now.toISOString() })
      .eq('id', userId);
    if (updErr) throw Errors.internal('deletion flag failed');

    // Sign user out of all sessions (auth admin)
    await admin.auth.admin.signOut(userData.user.id);

    await audit(admin, {
      user_id: userId, actor: 'user',
      action: 'account.delete_requested',
      target_type: 'profile', target_id: userId,
      metadata: { request_id: requestId, reason, hard_delete_at: hardDeleteAt.toISOString() },
    });
    structuredLog('info', requestId, { msg: 'account deletion scheduled', user_id: userId });

    return jsonResponse({
      ok: true,
      deletion_scheduled_at: now.toISOString(),
      hard_delete_at: hardDeleteAt.toISOString(),
    }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
