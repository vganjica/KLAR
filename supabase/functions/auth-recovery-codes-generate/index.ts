// POST /functions/v1/auth-recovery-codes-generate
//
// Closes PRODUCT_AUDIT.md tier 4.9 (no recovery codes / backup auth). Generates
// 10 single-use 8-character recovery codes, hashes them with a per-user salt,
// stores the hashes, and returns the plain codes ONCE for the user to save.
//
// Codes are 8 characters from a 30-char alphabet (digits + uppercase, excluding
// 0/O/1/I/L for phone-readability) — same alphabet as reference numbers.
// Format: XXXX-XXXX (eight chars + dash for readability).
//
// Replay: if the user already has unused codes, the request is rejected unless
// `regenerate=true` (which invalidates all existing codes and issues new ones).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { corsHeaders, preflight } from '../_shared/cors.ts';
import { Errors, errorResponse, jsonResponse } from '../_shared/errors.ts';
import { audit } from '../_shared/audit.ts';
import { logger } from '../_shared/logger.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RECOVERY_HASH_SALT = Deno.env.get('RECOVERY_HASH_SALT') ?? 'klar-recovery-salt-rotate-me';

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_COUNT = 10;
const CODE_LEN = 8;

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
    const regenerate = !!body?.regenerate;

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: userErr } = await admin.auth.getUser(auth);
    if (userErr || !userData.user) throw Errors.unauthorized();
    const userId = userData.user.id;

    // If unused codes already exist, refuse unless caller explicitly wants to rotate.
    const { count: existingUnused } = await admin
      .from('recovery_codes')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('used_at', null);
    if ((existingUnused ?? 0) > 0 && !regenerate) {
      throw Errors.conflict(
        'recovery codes already exist; pass {regenerate: true} to invalidate and re-issue',
      );
    }

    // Invalidate existing codes by marking them used (defensive — prevents the
    // old codes from working alongside new ones). Done as a single update.
    if (regenerate && (existingUnused ?? 0) > 0) {
      await admin
        .from('recovery_codes')
        .update({ used_at: new Date().toISOString() })
        .eq('user_id', userId)
        .is('used_at', null);
    }

    // Generate, hash, persist, return.
    const plainCodes: string[] = [];
    const rows: Array<{ user_id: string; code_hash: string }> = [];
    for (let i = 0; i < CODE_COUNT; i++) {
      const code = randomCode();
      plainCodes.push(formatForDisplay(code));
      rows.push({ user_id: userId, code_hash: await hashCode(code, userId) });
    }
    const { error: insertErr } = await admin.from('recovery_codes').insert(rows);
    if (insertErr) throw Errors.internal('recovery code insert failed');

    await audit(admin, {
      user_id: userId,
      actor: 'user',
      action: regenerate ? 'recovery_codes.regenerated' : 'recovery_codes.generated',
      target_type: 'profile',
      target_id: userId,
      metadata: { request_id: requestId, count: CODE_COUNT },
    });
    logger.info('recovery codes issued', {
      request_id: requestId,
      user_id: userId,
      count: CODE_COUNT,
      regenerate,
    });

    return jsonResponse(
      {
        codes: plainCodes,
        count: plainCodes.length,
        warning:
          'Save these codes now — they are shown only once and cannot be recovered. Each code works exactly one time.',
      },
      200,
      cors,
      requestId,
    );
  } catch (err) {
    return errorResponse(err, cors, requestId);
  }
});

/* helpers */

function randomCode(): string {
  const buf = new Uint8Array(CODE_LEN);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) {
    out += ALPHABET[buf[i] % ALPHABET.length];
  }
  return out;
}

function formatForDisplay(code: string): string {
  // Insert a dash mid-way so users find it easier to read.
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

async function hashCode(code: string, userId: string): Promise<string> {
  // Salt with both a server-wide secret and the user id so codes from one
  // user can't be confused with another even if hashes leak.
  const data = new TextEncoder().encode(`${RECOVERY_HASH_SALT}:${userId}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
