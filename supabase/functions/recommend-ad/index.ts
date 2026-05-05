// POST /functions/v1/recommend-ad
// Body: {} (auth via JWT)
// Returns: { ad: AdResponse | null }
//
// Returns at most ONE ad per call. Empty (null) is a valid, expected response —
// preserves trust by NOT filling Zone 9 with generic content.
//
// What is NEVER in the response:
//   - the user signals that fired the rule
//   - the trigger_reason / trigger_logic
//   - the eCPM / referral fee economics
// These are server-side concerns; leaking them = profile leak + partner-economics leak.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';
import { evaluate } from '../_shared/jsonlogic.ts';
import { gatherUserSignals } from '../_shared/signals.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface AdRow {
  id: string;
  partner_name: string;
  category: string;
  headline: string;
  subheadline: string;
  offer_detail: string | null;
  cta_text: string;
  cta_url: string;
  partner_logo_color: string | null;
  partner_logo_initial: string | null;
  trigger_logic: unknown;
  priority_score: number;
  ecpm_cad: number;
  monthly_impression_cap: number | null;
  dismiss_cooldown_d: number;
  sticky_window_h: number;
  novelty_until: string | null;
}

interface AdResponse {
  id: string;
  partner_name: string;
  category: string;
  headline: string;
  subheadline: string;
  offer_detail: string | null;
  cta_text: string;
  cta_url: string;
  partner_logo_color: string | null;
  partner_logo_initial: string | null;
  disclosure: string;
}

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

    // 1. Sticky window — if we showed a still-active ad recently, return it again.
    const stickyAd = await findStickyAd(admin, userId);
    if (stickyAd) {
      structuredLog('info', requestId, { msg: 'sticky-hit', user_id: userId, ad_id: stickyAd.id });
      return jsonResponse({ ad: shape(stickyAd) }, 200, cors, requestId);
    }

    // 2. Pull active inventory + user signals + dismissals + recent impressions in parallel.
    const [adsR, signals, dismissals, monthCounts] = await Promise.all([
      admin.from('financial_ads').select('*')
        .eq('is_active', true).eq('status', 'active'),
      gatherUserSignals(admin, userId),
      admin.from('ad_dismissals').select('ad_id, category, dismissed_at').eq('user_id', userId),
      admin.from('ad_impressions').select('ad_id')
        .gte('shown_at', new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()),
    ]);

    if (adsR.error) throw Errors.internal('inventory lookup failed');

    const ads: AdRow[] = adsR.data ?? [];
    const dismissedAds = new Set<string>();
    const dismissedCats = new Map<string, number>(); // category → cooldown cutoff (epoch ms)
    for (const d of dismissals.data ?? []) {
      const cooldownAd = ads.find((a) => a.id === d.ad_id);
      if (!cooldownAd) continue;
      const cutoff = new Date(d.dismissed_at).getTime() + cooldownAd.dismiss_cooldown_d * 86400_000;
      if (Date.now() < cutoff) dismissedAds.add(d.ad_id);
      // category-level: any dismissal in the last 7 days suppresses the whole category
      const catCut = new Date(d.dismissed_at).getTime() + 7 * 86400_000;
      if (Date.now() < catCut) dismissedCats.set(d.category, catCut);
    }

    // Pacing: count this month's impressions per ad
    const monthCountByAd = new Map<string, number>();
    for (const r of monthCounts.data ?? []) {
      monthCountByAd.set(r.ad_id, (monthCountByAd.get(r.ad_id) ?? 0) + 1);
    }

    // 3. Filter to eligible ads.
    const eligible: { ad: AdRow; score: number }[] = [];
    const signalsAsData = signals as unknown as Record<string, string | number | boolean | null>;

    for (const ad of ads) {
      if (dismissedAds.has(ad.id)) continue;
      if (dismissedCats.has(ad.category)) continue;
      if (ad.monthly_impression_cap && (monthCountByAd.get(ad.id) ?? 0) >= ad.monthly_impression_cap) continue;

      let fired = false;
      try {
        fired = !!evaluate(ad.trigger_logic as never, signalsAsData);
      } catch (e) {
        structuredLog('warn', requestId, { msg: 'rule eval failed', ad_id: ad.id, err: String(e) });
        continue;
      }
      if (!fired) continue;

      eligible.push({ ad, score: scoreAd(ad) });
    }

    // 4. No eligible ad → empty response.
    if (eligible.length === 0) {
      structuredLog('info', requestId, { msg: 'no eligible ad', user_id: userId });
      return jsonResponse({ ad: null }, 200, cors, requestId);
    }

    // 5. Pick top-scored. Stable: descending score, then partner_name asc.
    eligible.sort((a, b) =>
      b.score - a.score || a.ad.partner_name.localeCompare(b.ad.partner_name)
    );
    const winner = eligible[0].ad;

    // 6. Record impression (with audited trigger_reason — not in response).
    const triggerReason = `category:${winner.category} score:${eligible[0].score.toFixed(2)}`;
    await admin.from('ad_impressions').insert({
      user_id: userId,
      ad_id: winner.id,
      request_id: requestId,
      trigger_reason: triggerReason,
    });

    await audit(admin, {
      user_id: userId,
      actor: 'edge_function',
      action: 'ad.impression',
      target_type: 'financial_ad',
      target_id: winner.id,
      metadata: { request_id: requestId, category: winner.category },
    });

    structuredLog('info', requestId, {
      msg: 'ad served', user_id: userId, ad_id: winner.id,
      category: winner.category, score: eligible[0].score,
    });

    return jsonResponse({ ad: shape(winner) }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

/** Within sticky_window_h, return the same ad we already showed. */
async function findStickyAd(admin: ReturnType<typeof createClient>, userId: string): Promise<AdRow | null> {
  const { data: lastImps } = await admin
    .from('ad_impressions')
    .select('ad_id, shown_at')
    .eq('user_id', userId)
    .order('shown_at', { ascending: false })
    .limit(5);
  if (!lastImps || lastImps.length === 0) return null;

  for (const imp of lastImps) {
    const { data: ad } = await admin
      .from('financial_ads')
      .select('*')
      .eq('id', imp.ad_id)
      .eq('is_active', true)
      .eq('status', 'active')
      .maybeSingle();
    if (!ad) continue;

    const stickyMs = ad.sticky_window_h * 3600_000;
    if (Date.now() - new Date(imp.shown_at).getTime() < stickyMs) {
      // Also check it wasn't dismissed since
      const { data: dis } = await admin
        .from('ad_dismissals')
        .select('dismissed_at')
        .eq('user_id', userId)
        .eq('ad_id', ad.id)
        .maybeSingle();
      if (dis && new Date(dis.dismissed_at) > new Date(imp.shown_at)) continue;
      return ad as AdRow;
    }
  }
  return null;
}

/** score = priority × (eCPM + 1) × novelty_boost. Tunable in v2. */
function scoreAd(ad: AdRow): number {
  const novelty = ad.novelty_until && new Date(ad.novelty_until) > new Date() ? 1.5 : 1.0;
  return ad.priority_score * (Number(ad.ecpm_cad) + 1) * novelty;
}

/** Strip server-only fields. Add the FCAC disclosure copy. */
function shape(ad: AdRow): AdResponse {
  return {
    id: ad.id,
    partner_name: ad.partner_name,
    category: ad.category,
    headline: ad.headline,
    subheadline: ad.subheadline,
    offer_detail: ad.offer_detail,
    cta_text: ad.cta_text,
    cta_url: ad.cta_url,
    partner_logo_color: ad.partner_logo_color,
    partner_logo_initial: ad.partner_logo_initial,
    disclosure: 'KLAR may earn a referral fee if you apply. This is not financial advice.',
  };
}
