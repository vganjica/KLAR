// POST /functions/v1/auth-kyc-submit
// Body: { first_name, last_name, dob, unit?, street, city, postal, province }
// Returns: { ok: true, profile: { id, kyc_complete: true } }
//
// Validates Canadian KYC inputs server-side (defence-in-depth — client also
// validates), upserts profile fields, flips kyc_complete=true, audit-logged.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const PROVINCES = new Set(['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT']);
const POSTAL_RE = /^[A-CEGHJ-NPRSTVXY]\d[A-CEGHJ-NPRSTV-Z]\s?\d[A-CEGHJ-NPRSTV-Z]\d$/i;
const STREET_RE = /^\s*\d{1,6}[A-Z]?\s+\S{2,}/i;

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
    const first_name = String(body?.first_name ?? '').trim();
    const last_name = String(body?.last_name ?? '').trim();
    const dob = String(body?.dob ?? '').trim();
    const unit = String(body?.unit ?? '').trim() || null;
    const street = String(body?.street ?? '').trim();
    const city = String(body?.city ?? '').trim();
    const postal = String(body?.postal ?? '').trim().toUpperCase();
    const province = String(body?.province ?? '').trim().toUpperCase();

    if (first_name.length < 1) throw Errors.invalidInput('first_name required');
    if (last_name.length < 1) throw Errors.invalidInput('last_name required');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw Errors.invalidInput('dob must be YYYY-MM-DD');
    const dobDate = new Date(`${dob}T00:00:00Z`);
    const age = ageFromDate(dobDate);
    if (age === null || age < 18 || age > 120) throw Errors.invalidInput('Must be 18 or older');
    if (!STREET_RE.test(street)) throw Errors.invalidInput('Street address must include a civic number');
    if (city.length < 2) throw Errors.invalidInput('City required');
    if (!POSTAL_RE.test(postal)) throw Errors.invalidInput('Invalid Canadian postal code');
    if (!PROVINCES.has(province)) throw Errors.invalidInput('Invalid province');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    const fullStreet = unit ? `${unit}, ${street}` : street;

    const { error: updErr } = await admin.from('profiles').upsert({
      id: userId,
      full_name: `${first_name} ${last_name}`,
      date_of_birth: dob,
      street_address: fullStreet,
      city,
      postal_code: postal.replace(/\s/g, '').replace(/^(.{3})/, '$1 '),
      province,
      kyc_complete: true,
      pipeda_consent_at: new Date().toISOString(),
    });
    if (updErr) {
      structuredLog('error', requestId, { msg: 'profile upsert failed', err: updErr.message });
      throw Errors.internal('profile update failed');
    }

    await audit(admin, {
      user_id: userId, actor: 'user',
      action: 'auth.kyc.submit',
      target_type: 'profile', target_id: userId,
      metadata: { request_id: requestId, age, province },
    });

    structuredLog('info', requestId, { msg: 'kyc submitted', user_id: userId });
    return jsonResponse({ ok: true, profile: { id: userId, kyc_complete: true } }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

function ageFromDate(d: Date): number | null {
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const md = now.getUTCMonth() - d.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
