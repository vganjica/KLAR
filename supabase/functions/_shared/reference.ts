// Reference number generator — server-issued human-readable receipt id.
// Format: KLAR-YYYY-MM-XXXXXX (e.g. KLAR-2026-05-A8F3X9).
// XXXXXX is 6 chars from a 30-char alphabet (digits + uppercase letters,
// excluding 0/O/1/I/L to prevent transcription errors over the phone).
//
// Collision math at the format keyspace (30^6 = 729M) and KLAR's payment volume
// is essentially zero — paired with the per-row UNIQUE constraint on
// payment_transactions.reference_number, the worst case is a single retry.
//
// All helpers are pure + Deno-safe.

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // 30 chars
const SUFFIX_LEN = 6;

/** Build the reference. `now` defaults to the current time so callers can pin it for tests. */
export function generateReferenceNumber(now: Date = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const suffix = randomSuffix(SUFFIX_LEN);
  return `KLAR-${yyyy}-${mm}-${suffix}`;
}

/** Pure helper — exported for tests. */
export function randomSuffix(len: number): string {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ALPHABET[buf[i] % ALPHABET.length];
  }
  return out;
}

/** Loose validation — used for sanity checks on incoming user-typed references (support flow). */
export function isReferenceFormat(ref: string): boolean {
  return /^KLAR-\d{4}-\d{2}-[2-9A-HJ-NP-Z]{6}$/.test(ref);
}
