// POST /functions/v1/credit-score-fetch
// Body: {}  (auth via JWT)
// Returns: { score, change_30d, bureau, source }
//
// Pulls Equifax score for the logged-in user, writes a credit_scores row,
// returns score + delta vs prior month. Idempotent: if a score from the same
// day already exists, returns it instead of re-querying Equifax.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';
import { fetchCreditScore } from '../_shared/equifax.ts';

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

    // Same-day cache
    const { data: today } = await admin
      .from('credit_scores')
      .select('score, fetched_at')
      .eq('user_id', userId)
      .gte('fetched_at', new Date(Date.now() - 86400_000).toISOString())
      .order('fetched_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (today) {
      const change = await computeChange(admin, userId, today.score);
      return jsonResponse({ score: today.score, change_30d: change, bureau: 'equifax', source: 'cached' }, 200, cors, requestId);
    }

    // Fetch profile for Equifax payload
    const { data: profile } = await admin
      .from('profiles')
      .select('full_name, date_of_birth, postal_code')
      .eq('id', userId)
      .maybeSingle();

    const result = await fetchCreditScore({
      full_name: profile?.full_name ?? null,
      date_of_birth: profile?.date_of_birth ?? null,
      postal_code: profile?.postal_code ?? null,
    });

    const { error: insErr } = await admin.from('credit_scores').insert({
      user_id: userId, score: result.score, bureau: result.bureau,
    });
    if (insErr) throw Errors.internal('credit_scores insert failed');

    const change = await computeChange(admin, userId, result.score);

    await audit(admin, {
      user_id: userId, actor: 'edge_function',
      action: 'credit_score.fetch',
      metadata: { request_id: requestId, source: result.source, score: result.score },
    });

    structuredLog('info', requestId, { msg: 'credit score fetched', user_id: userId, score: result.score });
    return jsonResponse({ score: result.score, change_30d: change, bureau: 'equifax', source: result.source }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

async function computeChange(admin: ReturnType<typeof createClient>, userId: string, latest: number): Promise<number> {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data } = await admin
    .from('credit_scores')
    .select('score')
    .eq('user_id', userId)
    .lt('fetched_at', new Date(Date.now() - 86400_000).toISOString())
    .gte('fetched_at', since)
    .order('fetched_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  return data ? latest - data.score : 0;
}
