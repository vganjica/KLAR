// Shared CORS — locked-down by default.
// Closes PRODUCT_AUDIT.md tier 2.9 (CORS permissive default).
//
// Behaviour:
//   • Production (DENO_ENV=production): VELO_ALLOWED_ORIGINS MUST be set.
//     If unset, every cross-origin request is rejected — fail-closed.
//   • Development: defaults to a permissive '*' so local Expo + web work.
//
// The mobile app does not need CORS (native fetch doesn't enforce it), so
// in production VELO_ALLOWED_ORIGINS should be the marketing site domain
// (e.g. "https://klar.cards") + nothing else.

const ENV = Deno.env.get('DENO_ENV') ?? Deno.env.get('NODE_ENV') ?? 'development';
const RAW = Deno.env.get('VELO_ALLOWED_ORIGINS') ?? Deno.env.get('KLAR_ALLOWED_ORIGINS') ?? '';
const IS_PROD = ENV === 'production';

const allowed = RAW
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Dev fallback — only in non-prod.
const effectiveAllowed = IS_PROD ? allowed : (allowed.length ? allowed : ['*']);

export function corsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get('origin') ?? '';
  const wildcard = effectiveAllowed.includes('*');
  const ok = wildcard || (origin && effectiveAllowed.includes(origin));

  // Production fail-closed: if no allowlist set, refuse to send permissive headers.
  if (IS_PROD && effectiveAllowed.length === 0) {
    return {
      'Access-Control-Allow-Origin': 'null',
      Vary: 'Origin',
    };
  }

  return {
    'Access-Control-Allow-Origin': ok ? (wildcard ? '*' : origin) : 'null',
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, idempotency-key, x-request-id, x-velo-app-version, x-velo-platform, x-velo-device, x-klar-app-version, x-klar-platform, x-klar-device',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function preflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  return null;
}
