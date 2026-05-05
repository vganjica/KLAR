// Thin wrapper around Flinks v3 REST API.
//
// Auth model (verified against docs.flinks.com):
//   1. POST /BankingServices/GenerateAuthorizeToken
//        header: flinks-auth-key: <static_secret>
//        → returns { Token } with ~30 min lifetime
//   2. POST /BankingServices/Authorize (and other endpoints)
//        header: flinks-auth-key: <Token from step 1>
//
// Same header name, two different values. We cache the Token in-memory and
// refresh proactively (29 min) and reactively (on 401).
//
// Endpoints used:
//   POST /BankingServices/GenerateAuthorizeToken    — get short-lived Token
//   POST /BankingServices/Authorize                 — RequestId from LoginId
//   POST /BankingServices/GetAccountsSummary        — fetch accounts list
//   POST /BankingServices/GetAccountsDetail         — full balances + holder
//
// Sandbox vs production:
//   Sandbox uses the public toolbox instance with separate api/iframe hosts.
//   Set FLINKS_API_BASE + FLINKS_IFRAME_BASE explicitly to support that.

const FLINKS_API_BASE = Deno.env.get('FLINKS_API_BASE') ?? '';
const FLINKS_IFRAME_BASE = Deno.env.get('FLINKS_IFRAME_BASE') ?? '';
const FLINKS_CUSTOMER_ID = Deno.env.get('FLINKS_CUSTOMER_ID') ?? '';
const FLINKS_SECRET_KEY = Deno.env.get('FLINKS_SECRET_KEY') ?? '';

export const FLINKS_API_BASE_FULL = FLINKS_API_BASE && FLINKS_CUSTOMER_ID
  ? `${FLINKS_API_BASE.replace(/\/$/, '')}/v3/${FLINKS_CUSTOMER_ID}`
  : '';
export const FLINKS_IFRAME_BASE_FULL = FLINKS_IFRAME_BASE.replace(/\/$/, '');

export function flinksConfigured(): boolean {
  return !!FLINKS_API_BASE && !!FLINKS_CUSTOMER_ID && !!FLINKS_SECRET_KEY;
}

interface AuthorizeResp {
  HttpStatusCode: number;
  RequestId: string;
  Login?: { Id: string; Username?: string };
  Institution?: string;
  Accounts?: FlinksAccount[];
  ErrorMessage?: string;
  // Present when HttpStatusCode === 203 (MFA challenge required)
  SecurityChallenges?: Array<{ Type: string; Prompt: string }>;
}

export class FlinksAuthChallengeError extends Error {
  constructor(public requestId: string, public challenges: AuthorizeResp['SecurityChallenges']) {
    super('flinks_auth_challenge_required');
    this.name = 'FlinksAuthChallengeError';
  }
}

export interface FlinksAccount {
  Id: string;
  AccountNumber?: string;
  Title?: string;                   // e.g. "TD Cash Back Visa"
  Category?: 'Operations' | 'Credit' | 'Investment' | 'Loan';
  Type?: string;                    // Chequing, Savings, CreditCard, etc.
  Balance?: { Current?: number; Available?: number; Limit?: number };
  TransitNumber?: string;
  InstitutionNumber?: string;
  Holder?: { Name?: string };
}

interface AccountsResp {
  HttpStatusCode: number;
  Institution?: string;
  Accounts?: FlinksAccount[];
  ErrorMessage?: string;
}

/* ─── Authorize-Token cache ────────────────────────────────────────────────
   Tokens are valid 30 min. We cache for 29 min and refresh proactively.
   In a serverless runtime this cache lives only for the function-instance
   warm-window — that's fine; cold starts pay the +1 round trip. */
let tokenCache: { token: string; expiresAt: number } | null = null;

export async function getAuthorizeToken(forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && tokenCache && tokenCache.expiresAt > now + 30_000) {
    return tokenCache.token;
  }

  if (!FLINKS_API_BASE_FULL || !FLINKS_SECRET_KEY) {
    throw new Error('Flinks not configured (missing FLINKS_API_BASE / FLINKS_CUSTOMER_ID / FLINKS_SECRET_KEY)');
  }

  const res = await fetch(`${FLINKS_API_BASE_FULL}/BankingServices/GenerateAuthorizeToken`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'flinks-auth-key': FLINKS_SECRET_KEY,
    },
    body: JSON.stringify({}),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Flinks GenerateAuthorizeToken ${res.status}: ${text.slice(0, 300)}`);
  }
  const data = JSON.parse(text) as { Token: string; HttpStatusCode: number };
  if (!data.Token) throw new Error('Flinks did not return a Token');

  tokenCache = { token: data.Token, expiresAt: now + 29 * 60_000 };
  return data.Token;
}

/* ─── Wrapped POST with auto token-refresh on 401 ─────────────────────────── */
async function flinksFetch<T>(path: string, body: unknown, retried = false): Promise<T> {
  const token = await getAuthorizeToken();
  const res = await fetch(`${FLINKS_API_BASE_FULL}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'flinks-auth-key': token,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();

  // Token expired mid-flight → refresh and retry once.
  if (res.status === 401 && !retried) {
    tokenCache = null;
    return flinksFetch<T>(path, body, true);
  }

  if (!res.ok) {
    throw new Error(`Flinks ${path} ${res.status}: ${text.slice(0, 300)}`);
  }

  let parsed: unknown = null;
  try { parsed = JSON.parse(text); } catch { /* keep null */ }
  return parsed as T;
}

/**
 * Trade a LoginId from the iframe for a RequestId tied to fresh data.
 *
 * Status codes:
 *   200 → fully authenticated, RequestId returned
 *   203 → MFA challenge required (rare for iframe-issued LoginIds; common in
 *         direct-API testing). Throws FlinksAuthChallengeError so callers can
 *         surface a "please re-authenticate via iframe" message.
 */
export async function authorizeLogin(loginId: string): Promise<AuthorizeResp> {
  const res = await flinksFetch<AuthorizeResp>('/BankingServices/Authorize', {
    LoginId: loginId,
    MostRecentCached: false,
  });

  if (res.HttpStatusCode === 203 && res.SecurityChallenges?.length) {
    // The iframe should've handled this. If we hit 203 here it means the
    // LoginId is stale (session expired), the user logged out at the bank,
    // or 2FA was added since last connect. Caller catches and asks user to
    // reconnect via iframe.
    throw new FlinksAuthChallengeError(res.RequestId, res.SecurityChallenges);
  }

  return res;
}

/** Pull accounts summary for a RequestId — used immediately after Authorize. */
export function getAccountsSummary(requestId: string): Promise<AccountsResp> {
  return flinksFetch<AccountsResp>('/BankingServices/GetAccountsSummary', {
    RequestId: requestId,
    MostRecentCached: true,
  });
}

/** Pull full account detail (balances, holder, etc) — heavier than Summary. */
export function getAccountsDetail(requestId: string): Promise<AccountsResp> {
  return flinksFetch<AccountsResp>('/BankingServices/GetAccountsDetail', {
    RequestId: requestId,
    MostRecentCached: true,
  });
}
