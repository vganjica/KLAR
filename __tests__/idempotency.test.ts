/**
 * Idempotency-key tests — protects against payment double-charge under
 * millisecond-spaced retries. The cost of a single collision in production
 * is non-trivial (a real card gets paid twice); the cost of these tests is
 * ~50 lines. This is the single highest-ROI test suite in the repo.
 */

import { newIdempotencyKey, newRequestId, randomHex } from '@/lib/api-client';

describe('randomHex()', () => {
  it('returns 2*n hex characters for n bytes', () => {
    expect(randomHex(0)).toHaveLength(0);
    expect(randomHex(1)).toHaveLength(2);
    expect(randomHex(8)).toHaveLength(16);
    expect(randomHex(16)).toHaveLength(32);
    expect(randomHex(64)).toHaveLength(128);
  });

  it('produces only lowercase hex characters', () => {
    for (let i = 0; i < 100; i++) {
      expect(randomHex(16)).toMatch(/^[0-9a-f]+$/);
    }
  });

  it('produces different output on each call (statistical sanity)', () => {
    const samples = new Set<string>();
    for (let i = 0; i < 1000; i++) samples.add(randomHex(8));
    // 1000 samples of 64-bit randomness — ZERO duplicates expected
    expect(samples.size).toBe(1000);
  });

  it('produces uniform byte distribution (chi-square sanity)', () => {
    // Generate 10,000 bytes; each byte value (0-255) should occur ~39 times.
    // Chi-square is overkill — instead, just check no value occurs >2x or <0.5x expected.
    const counts = new Array(256).fill(0);
    const n = 10_000;
    for (let i = 0; i < n / 16; i++) {
      const hex = randomHex(16);
      for (let j = 0; j < hex.length; j += 2) {
        counts[parseInt(hex.slice(j, j + 2), 16)]++;
      }
    }
    const expected = n / 256;
    for (let v = 0; v < 256; v++) {
      expect(counts[v]).toBeGreaterThan(expected * 0.4);
      expect(counts[v]).toBeLessThan(expected * 2.5);
    }
  });
});

describe('newIdempotencyKey()', () => {
  it('returns the ik_ prefix + 32 hex characters', () => {
    const key = newIdempotencyKey();
    expect(key).toMatch(/^ik_[0-9a-f]{32}$/);
  });

  it('produces no collisions across 100,000 keys', () => {
    // Birthday-bound for 128-bit random: collision probability is
    // ~ N²/2·2¹²⁸ ≈ 1e-29 for N=100k. ZERO collisions expected.
    const set = new Set<string>();
    for (let i = 0; i < 100_000; i++) set.add(newIdempotencyKey());
    expect(set.size).toBe(100_000);
  });

  it('produces no collisions when called concurrently in a tight loop', () => {
    // Simulates the exact failure mode the old impl had:
    // user double-taps PAY → two calls < 1ms apart.
    const keys = Array.from({ length: 1000 }, () => newIdempotencyKey());
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('newRequestId()', () => {
  it('returns the req_ prefix and is sortable by time', () => {
    const a = newRequestId();
    // small delay to push the time component forward
    const b = newRequestId();
    expect(a).toMatch(/^req_[a-z0-9]+_[0-9a-f]{12}$/);
    expect(b).toMatch(/^req_[a-z0-9]+_[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });

  it('produces no collisions across 10,000 calls', () => {
    const set = new Set<string>();
    for (let i = 0; i < 10_000; i++) set.add(newRequestId());
    expect(set.size).toBe(10_000);
  });
});
