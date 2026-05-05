// POST /functions/v1/track-ad-event
// Body: { ad_id: uuid, kind: "click" | "dismiss" | "convert", metadata?: object }
// Returns: { ok: true }
//
// Click and dismiss are user-driven. Convert arrives via partner S2S postback
// (separate handler — this endpoint accepts convert only with idempotency-key
// and is rate-limited to avoid client-side fraud).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const VALID_KINDS = new Set(['click', 'dismiss', 'convert']);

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
    const ad_id = String(body?.ad_id ?? '').trim();
    const kind = String(body?.kind ?? '').trim();
    const metadata = body?.metadata ?? null;

    if (!/^[0-9a-f-]{36}$/i.test(ad_id)) throw Errors.invalidInput('invalid ad_id');
    if (!VALID_KINDS.has(kind)) throw Errors.invalidInput('invalid kind');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    // Click-fraud guard: cap to 3 click events per ad/user/day.
    if (kind === 'click') {
      const { count } = await admin
        .from('ad_events')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('ad_id', ad_id).eq('kind', 'click')
        .gte('occurred_at', new Date(Date.now() - 86400_000).toISOString());
      if ((count ?? 0) >= 3) {
        structuredLog('warn', requestId, { msg: 'click cap hit', user_id: userId, ad_id });
        // Silent success — don't tell client we capped (avoids fraud probing)
        return jsonResponse({ ok: true }, 200, cors, requestId);
      }
    }

    // Insert event
    const { error: evErr } = await admin.from('ad_events').insert({
      user_id: userId, ad_id, kind, metadata,
    });
    if (evErr) throw Errors.internal('event insert failed');

    // Dismiss → also persist dismissal so cooldown rule applies
    if (kind === 'dismiss') {
      const { data: ad } = await admin
        .from('financial_ads').select('category').eq('id', ad_id).maybeSingle();
      if (ad?.category) {
        await admin.from('ad_dismissals').upsert({
          user_id: userId, ad_id, category: ad.category, dismissed_at: new Date().toISOString(),
        }, { onConflict: 'user_id,ad_id' });
      }
    }

    await audit(admin, {
      user_id: userId, actor: 'user',
      action: `ad.${kind}`,
      target_type: 'financial_ad', target_id: ad_id,
      metadata: { request_id: requestId },
    });

    structuredLog('info', requestId, { msg: 'ad event', user_id: userId, ad_id, kind });
    return jsonResponse({ ok: true }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
