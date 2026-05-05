// POST /functions/v1/bank-connect-exchange
//
// Companion to bank-connect-init. Exchanges the short-lived public_token
// returned by Plaid Link for a permanent access_token, then fetches the
// user's accounts + identity and upserts them into our DB.
//
// Auth:    Required (JWT).
// Body:    { public_token: string, institution?: string }
// Returns: { accounts: number, cards: number, institution: string,
//            profile_prefill?: { first_name, last_name } }
//
// What it does:
//   1. Auth + rate limit
//   2. /item/public_token/exchange  → access_token + item_id
//   3. /accounts/get                → bank account list
//   4. /identity/get                → first_name + last_name (for KYC prefill)
//   5. Upsert bank_accounts rows (only chequing for now)
//   6. Audit trail
//
// Sensitive: access_token is stored in plaid_items table (encrypted at rest
// via Supabase Postgres TDE). Never returned to the client.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit } from '../_shared/audit.ts';
import { logger } from '../_shared/logger.ts';
import { checkUserRateLimits, FlinksIngestRules } from '../_shared/rate-limit.ts';
import { flinksConfigured, authorizeLogin, getAccountsSummary, FlinksAccount, FlinksAuthChallengeError } from '../_shared/flinks.ts';

const PROVIDER = (Deno.env.get('BANK_CONNECT_PROVIDER') ?? 'plaid').toLowerCase();

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const PLAID_ENV = Deno.env.get('PLAID_ENV') ?? 'sandbox';
const PLAID_CLIENT_ID = Deno.env.get('PLAID_CLIENT_ID') ?? '';
const PLAID_SECRET = Deno.env.get('PLAID_SECRET') ?? '';

const PLAID_HOST: Record<string, string> = {
  sandbox:     'https://sandbox.plaid.com',
  development: 'https://development.plaid.com',
  production:  'https://production.plaid.com',
};

interface PlaidAccount {
  account_id: string;
  name: string;
  mask: string | null;            // last 4 digits
  subtype: string | null;         // 'checking' | 'savings' | 'credit card' | ...
  type: string;                   // 'depository' | 'credit'
  balances: {
    available: number | null;
    current: number | null;
    iso_currency_code: string | null;
  };
}

interface PlaidIdentityName {
  data: string;
  type?: string;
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

    const body = await req.json().catch(() => ({}));
    const publicToken = String(body?.public_token ?? '').trim();
    const institution = String(body?.institution ?? 'Bank').trim().slice(0, 64);
    if (!publicToken) throw Errors.invalidInput('public_token required');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    await checkUserRateLimits(admin, FlinksIngestRules, userId);

    /* ── Flinks branch ──────────────────────────────────────────────────── */
    if (PROVIDER === 'flinks') {
      if (!flinksConfigured()) throw Errors.internal('flinks credentials not configured');

      // For Flinks, the "public_token" we receive is actually the LoginId
      // returned from the Flinks Connect iframe.
      const loginId = publicToken;

      let auth;
      try {
        auth = await authorizeLogin(loginId);
      } catch (e) {
        if (e instanceof FlinksAuthChallengeError) {
          // Surface a stable error code so the mobile app can route the user
          // back to the bank-connect iframe to re-authenticate.
          throw Errors.invalidInput(
            'reauth_required: bank session expired — please reconnect this bank',
          );
        }
        throw e;
      }
      if (auth.HttpStatusCode !== 200 || !auth.RequestId) {
        throw Errors.invalidInput(auth.ErrorMessage ?? 'flinks authorize failed');
      }

      const summary = await getAccountsSummary(auth.RequestId);
      const flinksAccounts: FlinksAccount[] = summary.Accounts ?? [];
      const flinksInstitution = summary.Institution ?? auth.Institution ?? institution;

      // Chequing/savings (depository) accounts → bank_accounts
      const depositoryAccounts = flinksAccounts.filter(
        (a) => a.Category === 'Operations' &&
               (a.Type?.toLowerCase().includes('chequing') || a.Type?.toLowerCase().includes('checking')),
      );

      // Credit cards → bank_accounts as account_type='credit_card' WITH statement balance
      const creditAccounts = flinksAccounts.filter((a) => a.Category === 'Credit');

      // NOTE: flinks_connection_id is a uuid FK to flinks_connections table,
      // which requires AES-encrypted loginId storage. For sandbox we leave it
      // null and rely on the audit log for traceability. Production hardening:
      // add a flinks_connections insert with pgsodium-encrypted loginId.
      const nowIso = new Date().toISOString();

      let chequingInserted = 0;
      for (const a of depositoryAccounts) {
        const last4 = (a.AccountNumber ?? '').slice(-4) || '0000';
        const { error } = await admin
          .from('bank_accounts')
          .upsert({
            user_id: userId,
            flinks_connection_id: null,
            bank_brand: flinksInstitution,
            account_name: a.Title ?? 'Chequing',
            account_type: 'chequing',
            last4,
            balance: a.Balance?.Current ?? 0,
            available: a.Balance?.Available ?? null,
            is_primary: chequingInserted === 0,
            status: 'active',
          }, { onConflict: 'user_id,last4,bank_brand' });
        if (error) {
          logger.warn('flinks bank_account upsert failed', { error: error.message, last4 });
        } else {
          chequingInserted++;
        }
      }

      // Pre-fill credit card statement balances. Flinks Canada DOES return
      // these, unlike Plaid Canada — this is the entire reason we use Flinks
      // for credit cards. `balance` column is the last-reported statement
      // balance (Flinks Current with MostRecentCached:true).
      let cardsInserted = 0;
      for (const a of creditAccounts) {
        const last4 = (a.AccountNumber ?? '').slice(-4) || '0000';
        const balance = a.Balance?.Current ?? 0;
        const limit = a.Balance?.Limit ?? null;
        const utilizationPct = limit && limit > 0
          ? Math.round((balance / limit) * 100 * 100) / 100
          : null;
        const { error } = await admin
          .from('credit_cards')
          .upsert({
            user_id: userId,
            flinks_connection_id: null,
            bank_brand: flinksInstitution,
            card_name: a.Title ?? 'Credit Card',
            last4,
            balance,
            credit_limit: limit,
            available: limit !== null && balance !== null ? Math.max(0, limit - balance) : null,
            utilization_pct: utilizationPct,
            status: 'active',
            last_fetched_at: nowIso,
            last_statement_at: nowIso,
          }, { onConflict: 'user_id,last4,bank_brand' });
        if (error) {
          logger.warn('flinks credit_card upsert failed', { error: error.message, last4 });
        } else {
          cardsInserted++;
        }
      }

      const holderName = flinksAccounts[0]?.Holder?.Name ?? null;
      const profilePrefill = holderName
        ? (() => {
            const parts = holderName.trim().split(/\s+/);
            return { first_name: parts[0] ?? null, last_name: parts.slice(1).join(' ') || null };
          })()
        : undefined;

      await audit(admin, {
        user_id: userId,
        actor: 'user',
        action: 'bank_connect.completed',
        target_type: 'profile',
        target_id: userId,
        metadata: {
          request_id: requestId,
          provider: 'flinks',
          institution: flinksInstitution,
          login_id: auth.Login?.Id ?? loginId,
          chequing_accounts: chequingInserted,
          credit_cards: cardsInserted,
        },
      });

      logger.info('flinks bank connected', {
        request_id: requestId,
        user_id: userId,
        provider: 'flinks',
        institution: flinksInstitution,
        chequing: chequingInserted,
        credit_cards: cardsInserted,
      });

      return jsonResponse({
        accounts: chequingInserted,
        cards: cardsInserted,
        institution: flinksInstitution,
        profile_prefill: profilePrefill,
      }, 200, cors, requestId);
    }

    /* ── Plaid branch (default) ─────────────────────────────────────────── */
    if (!PLAID_CLIENT_ID || !PLAID_SECRET) {
      throw Errors.internal('plaid credentials not configured');
    }

    const host = PLAID_HOST[PLAID_ENV] ?? PLAID_HOST.sandbox;

    /* ── Step 1: exchange public_token ───────────────────────────────────── */
    const exchangeRes = await fetch(`${host}/item/public_token/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: PLAID_CLIENT_ID,
        secret: PLAID_SECRET,
        public_token: publicToken,
      }),
    });
    if (!exchangeRes.ok) {
      const errBody = await exchangeRes.text().catch(() => '');
      logger.error('plaid exchange failed', { status: exchangeRes.status, body: errBody });
      throw Errors.invalidInput('bank link expired or invalid — try connecting again');
    }
    const exchangeData = await exchangeRes.json();
    const accessToken: string = exchangeData.access_token;
    const itemId: string = exchangeData.item_id;
    if (!accessToken || !itemId) throw Errors.internal('plaid returned malformed exchange response');

    /* ── Step 2: fetch accounts ──────────────────────────────────────────── */
    const accountsRes = await fetch(`${host}/accounts/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: PLAID_CLIENT_ID,
        secret: PLAID_SECRET,
        access_token: accessToken,
      }),
    });
    if (!accountsRes.ok) throw Errors.internal('plaid /accounts/get failed');
    const accountsData = await accountsRes.json();
    const plaidAccounts: PlaidAccount[] = accountsData.accounts ?? [];
    const plaidInstitution: string =
      accountsData.item?.institution_id || institution;

    /* ── Step 3: fetch identity for profile prefill (best-effort) ───────── */
    let firstName: string | null = null;
    let lastName: string | null = null;
    try {
      const idRes = await fetch(`${host}/identity/get`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: PLAID_CLIENT_ID,
          secret: PLAID_SECRET,
          access_token: accessToken,
        }),
      });
      if (idRes.ok) {
        const idData = await idRes.json();
        const owner = idData.accounts?.[0]?.owners?.[0];
        const name: PlaidIdentityName | undefined = owner?.names?.[0];
        if (typeof name === 'string') {
          const parts = (name as unknown as string).trim().split(/\s+/);
          firstName = parts[0] ?? null;
          lastName = parts.slice(1).join(' ') || null;
        } else if (name?.data) {
          const parts = name.data.trim().split(/\s+/);
          firstName = parts[0] ?? null;
          lastName = parts.slice(1).join(' ') || null;
        }
      }
    } catch (e) {
      logger.warn('plaid identity fetch failed', { error: String(e) });
      // Non-fatal — KYC prefill is a nice-to-have, the connection still works.
    }

    /* ── Step 4: persist plaid_item + bank accounts ──────────────────────── */
    // Persist the Plaid item (long-lived access_token).
    await admin
      .from('plaid_items')
      .upsert({
        user_id: userId,
        item_id: itemId,
        access_token: accessToken,
        institution: plaidInstitution,
        status: 'active',
      }, { onConflict: 'item_id' });

    // Filter to depository chequing accounts — those are the only ones we
    // pay credit cards FROM. Credit-card accounts are handled separately.
    const depositoryAccounts = plaidAccounts.filter(
      (a) => a.type === 'depository' && (a.subtype === 'checking' || a.subtype === 'chequing'),
    );

    let inserted = 0;
    for (const a of depositoryAccounts) {
      // flinks_connection_id is a uuid FK to flinks_connections. Plaid items
      // are tracked in `plaid_items` (item_id PK); we leave this null here
      // so we don't violate the FK. Plaid item linkage stays via the parallel
      // `plaid_items` upsert above.
      const { error } = await admin
        .from('bank_accounts')
        .upsert({
          user_id: userId,
          flinks_connection_id: null,
          bank_brand: plaidInstitution,
          account_name: a.name,
          account_type: a.subtype === 'savings' ? 'savings' : 'chequing',
          last4: a.mask ?? '0000',
          balance: a.balances.current ?? 0,
          available: a.balances.available ?? null,
          is_primary: inserted === 0,
          status: 'active',
        }, { onConflict: 'user_id,last4,bank_brand' });
      if (!error) inserted++;
    }

    // Credit cards — Plaid Canada does NOT return statement balances. We log
    // the credit-type accounts so they're visible but flag balance as null.
    const creditAccounts = plaidAccounts.filter((a) => a.type === 'credit');

    /* ── Step 5: audit ───────────────────────────────────────────────────── */
    await audit(admin, {
      user_id: userId,
      actor: 'user',
      action: 'bank_connect.completed',
      target_type: 'profile',
      target_id: userId,
      metadata: {
        request_id: requestId,
        provider: 'plaid',
        env: PLAID_ENV,
        institution: plaidInstitution,
        item_id: itemId,
        chequing_accounts: inserted,
        credit_cards_seen: creditAccounts.length,
      },
    });

    logger.info('bank connected', {
      request_id: requestId,
      user_id: userId,
      provider: 'plaid',
      institution: plaidInstitution,
      accounts: inserted,
    });

    return jsonResponse({
      accounts: inserted,
      cards: creditAccounts.length,
      institution: plaidInstitution,
      profile_prefill: firstName || lastName ? { first_name: firstName, last_name: lastName } : undefined,
    }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});
