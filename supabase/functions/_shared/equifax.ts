// Equifax Canada credit-score fetch.
//
// Real Equifax APIs (Inform Canada) require OAuth + signed requests + production
// credentials behind an enterprise contract. Sandbox API is gated to vetted
// partners. Until live access lands, this module returns a deterministic
// mocked score derived from the user's data so end-to-end flow works.

const EQUIFAX_CLIENT_ID = Deno.env.get('EQUIFAX_CLIENT_ID') ?? '';
const EQUIFAX_SANDBOX = Deno.env.get('EQUIFAX_SANDBOX') ?? '';   // 'true' = use sandbox URLs
const EQUIFAX_BASE = EQUIFAX_SANDBOX === 'true'
  ? 'https://api.sandbox.equifax.ca'
  : 'https://api.equifax.ca';

export interface CreditScoreResult {
  score: number;             // 300–900 (Equifax Canada scale)
  bureau: 'equifax';
  fetched_at: string;
  source: 'live' | 'mock';   // audit trail
}

export interface ProfileForScore {
  full_name?: string | null;
  date_of_birth?: string | null;
  postal_code?: string | null;
}

export async function fetchCreditScore(profile: ProfileForScore): Promise<CreditScoreResult> {
  // ── Live path (gated on real credentials being present) ─────────────────────
  if (EQUIFAX_CLIENT_ID && EQUIFAX_SANDBOX !== 'true') {
    // TODO: implement OAuth2 client-credentials → /credit-score/v1/score
    // const token = await getAccessToken();
    // const res = await fetch(`${EQUIFAX_BASE}/credit-score/v1/score`, ...)
    // return { score, bureau: 'equifax', fetched_at: ..., source: 'live' };
    throw new Error('Equifax live integration not implemented');
  }

  // ── Sandbox / mock — deterministic from name+DOB so each user gets a stable score
  const seed = hashCode(`${profile.full_name ?? ''}|${profile.date_of_birth ?? ''}`);
  const score = 660 + Math.abs(seed) % 240;   // 660–899, weighted toward "Good"
  return { score, bureau: 'equifax', fetched_at: new Date().toISOString(), source: 'mock' };
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}
