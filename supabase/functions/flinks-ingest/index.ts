// POST /functions/v1/flinks-ingest
// Body: { login_id: string, institution: string }
// Returns: { connection_id, cards: number, accounts: number, profile_prefill: {...} }
//
// Called by the client after the Flinks iframe completes. Server-side:
//   1. Auth user
//   2. Authorize loginId → fresh RequestId
//   3. Pull AccountsSummary
//   4. Encrypt loginId → store in flinks_connections
//   5. Upsert credit_cards / bank_accounts from the payload
//   6. Return KYC pre-fill (name from holder) for the KYC screen
//
// Encryption note: storing raw Flinks loginId at rest is a compliance risk.
// We use AES-256-GCM with FLINKS_LOGIN_ID_KEY (32-byte hex env). Falls back
// to plaintext in dev if the key isn't set, with a loud warning.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit, structuredLog } from '../_shared/audit.ts';
import { authorizeLogin, getAccountsSummary, flinksConfigured, FlinksAccount } from '../_shared/flinks.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ENC_KEY_HEX = Deno.env.get('FLINKS_LOGIN_ID_KEY') ?? '';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const cors = corsHeaders(req);
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();

  try {
    if (req.method !== 'POST') throw Errors.invalidInput('method not allowed');
    if (!flinksConfigured()) throw Errors.internal('Flinks not configured');

    const authHeader = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!authHeader) throw Errors.unauthorized();

    const body = await req.json().catch(() => ({}));
    const login_id = String(body?.login_id ?? '').trim();
    const institution = String(body?.institution ?? '').trim();
    if (!login_id) throw Errors.invalidInput('login_id required');

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(authHeader);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    // 1. Authorize → RequestId
    const authResp = await authorizeLogin(login_id);
    if (authResp.HttpStatusCode >= 400 || !authResp.RequestId) {
      structuredLog('error', requestId, { msg: 'flinks authorize failed', resp: authResp });
      throw Errors.upstream('Flinks authorize failed');
    }

    // 2. Pull accounts
    const accountsResp = await getAccountsSummary(authResp.RequestId);
    if (accountsResp.HttpStatusCode >= 400) {
      structuredLog('error', requestId, { msg: 'flinks accounts failed', resp: accountsResp });
      throw Errors.upstream('Flinks accounts fetch failed');
    }
    const flinksAccounts = accountsResp.Accounts ?? authResp.Accounts ?? [];
    const inst = institution || accountsResp.Institution || authResp.Institution || 'Unknown';

    // 3. Encrypt loginId
    const login_id_enc = await encryptLoginId(login_id);

    // 4. Insert connection
    const { data: conn, error: connErr } = await admin
      .from('flinks_connections')
      .insert({
        user_id: userId,
        institution: inst,
        login_id_enc,
        request_id: authResp.RequestId,
        status: 'active',
        last_refresh_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (connErr || !conn) {
      structuredLog('error', requestId, { msg: 'connection insert failed', err: connErr?.message });
      throw Errors.internal('connection insert failed');
    }

    // 5. Upsert credit cards + bank accounts
    let cardCount = 0;
    let bankCount = 0;
    const cardRows: unknown[] = [];
    const bankRows: unknown[] = [];

    for (const a of flinksAccounts) {
      const last4 = (a.AccountNumber ?? '').slice(-4);
      if (!last4) continue;

      if (isCreditCard(a)) {
        cardRows.push({
          user_id: userId,
          flinks_connection_id: conn.id,
          bank_brand: inst,
          card_name: a.Title ?? `${inst} Card`,
          last4,
          balance: a.Balance?.Current ?? 0,
          credit_limit: a.Balance?.Limit ?? null,
          available: a.Balance?.Available ?? null,
          status: 'active',
          last_fetched_at: new Date().toISOString(),
        });
      } else if (a.Category === 'Operations' || /chequing|savings/i.test(a.Type ?? '')) {
        bankRows.push({
          user_id: userId,
          flinks_connection_id: conn.id,
          bank_brand: inst,
          account_name: a.Title ?? `${inst} Account`,
          account_type: /savings/i.test(a.Type ?? '') ? 'savings' : 'chequing',
          last4,
          balance: a.Balance?.Current ?? 0,
          available: a.Balance?.Available ?? null,
          status: 'active',
        });
      }
    }

    if (cardRows.length) {
      const { error } = await admin.from('credit_cards').insert(cardRows);
      if (!error) cardCount = cardRows.length;
    }
    if (bankRows.length) {
      const { error } = await admin.from('bank_accounts').insert(bankRows);
      if (!error) bankCount = bankRows.length;
    }

    // 6. KYC pre-fill — extract name from first account's Holder if available
    const holder = flinksAccounts.find((a) => a.Holder?.Name)?.Holder?.Name ?? null;
    const profilePrefill = holder
      ? splitName(holder)
      : { first_name: null, last_name: null };

    await audit(admin, {
      user_id: userId, actor: 'edge_function',
      action: 'flinks.connect',
      target_type: 'flinks_connection', target_id: conn.id,
      metadata: { request_id: requestId, institution: inst, cards: cardCount, banks: bankCount },
    });

    structuredLog('info', requestId, {
      msg: 'flinks ingest complete', user_id: userId,
      institution: inst, cards: cardCount, banks: bankCount,
    });

    return jsonResponse({
      connection_id: conn.id,
      institution: inst,
      cards: cardCount,
      accounts: bankCount,
      profile_prefill: profilePrefill,
    }, 200, cors, requestId);
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

function isCreditCard(a: FlinksAccount): boolean {
  if (a.Category === 'Credit') return true;
  if (/credit\s*card/i.test(a.Type ?? '')) return true;
  if (a.Balance?.Limit && a.Balance.Limit > 0) return true;
  return false;
}

function splitName(full: string): { first_name: string | null; last_name: string | null } {
  const parts = full.trim().split(/\s+/);
  if (parts.length === 0) return { first_name: null, last_name: null };
  if (parts.length === 1) return { first_name: parts[0], last_name: null };
  return { first_name: parts[0], last_name: parts.slice(1).join(' ') };
}

// AES-256-GCM with a 32-byte key. Output format: base64(iv | ciphertext | tag).
async function encryptLoginId(plaintext: string): Promise<string> {
  if (!ENC_KEY_HEX) {
    console.warn(JSON.stringify({ level: 'warn', msg: 'FLINKS_LOGIN_ID_KEY not set — storing in plaintext (dev only)' }));
    return plaintext;
  }
  const keyBytes = hexToBytes(ENC_KEY_HEX);
  if (keyBytes.length !== 32) throw new Error('FLINKS_LOGIN_ID_KEY must be 32 bytes hex');
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return btoa(String.fromCharCode(...out));
}
function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
