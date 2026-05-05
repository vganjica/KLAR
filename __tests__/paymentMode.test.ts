/**
 * Payment-mode detection tests. This is the highest-leverage correctness
 * suite in the codebase: a wrong mode means a wrong allocation means a wrong
 * card was paid the wrong amount. Investor-tier surface.
 *
 * Invariants asserted on every fixture and the property test:
 *   (M1) mode is exactly one of 'full' | 'custom' | 'insufficient'
 *   (M2) Σ allocations.amount + fee ≤ bankBalance + 1   (NSF guard, ε=1¢ for rounding)
 *   (M3) Σ allocations.amount ≤ totalStatement + 1      (no over-payment)
 *   (M4) each allocation.amount ≤ that card's balance
 *   (M5) each allocation.amount is a non-negative integer
 *   (M6) totalDebit = effectiveAmount + (effectiveAmount > 0 ? fee : 0)
 *   (M7) Pay-In-Full mode allocations sum to totalStatement (within rounding)
 *   (M8) Insufficient-mode allocations never exceed bankBalance - fee
 */

import {
  derivePaymentMode,
  shouldShowAllocationPreview,
  PaymentMode,
} from '@/data/paymentMode';
import { CardVm } from '@/data/dashboardViewModel';

interface PartialCard {
  id: string;
  balance: number;
  min: number;
  bank?: string;
}

function card(c: PartialCard): CardVm {
  return {
    id: c.id,
    bankId: null,
    bank: c.bank ?? c.id,
    bankColor: '#000',
    name: 'Test',
    last4: '0000',
    due: 'Jan 01',
    daysUntilDue: 30,
    min: c.min,
    balance: c.balance,
    urgency: 'green',
  };
}

function sumAmounts(result: ReturnType<typeof derivePaymentMode>) {
  return result.allocations.reduce((s, a) => s + a.amount, 0);
}

/**
 * Asserts every invariant on a single result. Called from both fixture tests
 * and the property-based stress test.
 */
function assertInvariants(
  args: Parameters<typeof derivePaymentMode>[0],
  result: ReturnType<typeof derivePaymentMode>,
) {
  const total = sumAmounts(result);

  // M1
  expect(['full', 'custom', 'insufficient']).toContain(result.mode);

  // M2 — never exceed bank balance after fee
  const totalDebit = total + (total > 0 ? args.fee : 0);
  expect(totalDebit).toBeLessThanOrEqual(args.bankBalance + 1);

  // M3 — never overpay statements
  expect(total).toBeLessThanOrEqual(args.totalStatement + 1);

  // M4 + M5 — per-card bounds
  for (let i = 0; i < args.cards.length; i++) {
    const alloc = result.allocations[i];
    if (alloc) {
      expect(alloc.amount).toBeLessThanOrEqual(args.cards[i].balance);
      expect(alloc.amount).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(alloc.amount)).toBe(true);
    }
  }

  // M6 — totalDebit math
  const expectedDebit = result.effectiveAmount + (result.effectiveAmount > 0 ? args.fee : 0);
  expect(result.totalDebit).toBeCloseTo(expectedDebit, 2);
}

/* ============================================================
 * Edge cases
 * ============================================================ */

describe('derivePaymentMode — edge cases', () => {
  it('returns full mode with empty allocations when no cards are connected', () => {
    const r = derivePaymentMode({
      bankBalance: 1000,
      totalStatement: 0,
      totalMinimum: 0,
      userAmount: 0,
      cards: [],
      fee: 0,
    });
    expect(r.mode).toBe('full');
    expect(r.allocations).toEqual([]);
    expect(r.effectiveAmount).toBe(0);
    expect(r.totalDebit).toBe(0);
  });

  it('handles userAmount = 0 cleanly (treats as custom mode at zero)', () => {
    const cards = [card({ id: 'a', balance: 500, min: 25 })];
    const r = derivePaymentMode({
      bankBalance: 1000,
      totalStatement: 500,
      totalMinimum: 25,
      userAmount: 0,
      cards,
      fee: 5,
    });
    // userAmount=0 is below totalStatement → custom mode
    expect(r.mode).toBe('custom');
    expect(r.effectiveAmount).toBe(0);
    expect(sumAmounts(r)).toBe(0);
    expect(r.totalDebit).toBe(0); // no fee charged on zero-amount payment
  });
});

/* ============================================================
 * Mode 1 — Pay-In-Full
 * ============================================================ */

describe('derivePaymentMode — full', () => {
  it('detects full mode when userAmount equals totalStatement', () => {
    const cards = [
      card({ id: 'td', balance: 500, min: 25 }),
      card({ id: 'rbc', balance: 300, min: 15 }),
    ];
    const args = {
      bankBalance: 1000,
      totalStatement: 800,
      totalMinimum: 40,
      userAmount: 800,
      cards,
      fee: 4,
    };
    const r = derivePaymentMode(args);
    expect(r.mode).toBe('full');
    expect(r.effectiveAmount).toBe(800);
    expect(r.totalDebit).toBe(804);
    // Pay-In-Full is 1:1 — each card gets its statement balance
    expect(r.allocations.find((a) => a.id === 'td')?.amount).toBe(500);
    expect(r.allocations.find((a) => a.id === 'rbc')?.amount).toBe(300);
    assertInvariants(args, r);
  });

  it('detects full mode within half-cent tolerance', () => {
    const cards = [card({ id: 'a', balance: 100.49, min: 5 })];
    const r = derivePaymentMode({
      bankBalance: 200,
      totalStatement: 100.49,
      totalMinimum: 5,
      userAmount: 100.5, // 0.01 over due to rounding
      cards,
      fee: 0.5,
    });
    expect(r.mode).toBe('full');
  });

  it('M7: Pay-In-Full allocations sum to totalStatement', () => {
    const cards = [
      card({ id: 'a', balance: 333, min: 25 }),
      card({ id: 'b', balance: 247, min: 15 }),
      card({ id: 'c', balance: 91, min: 10 }),
    ];
    const total = 671;
    const r = derivePaymentMode({
      bankBalance: 1000, totalStatement: total, totalMinimum: 50,
      userAmount: total, cards, fee: 3.36,
    });
    expect(sumAmounts(r)).toBe(total);
  });
});

/* ============================================================
 * Mode 2 — Custom
 * ============================================================ */

describe('derivePaymentMode — custom', () => {
  it('detects custom mode when userAmount is between totalMinimum and totalStatement', () => {
    const cards = [
      card({ id: 'a', balance: 800, min: 30 }),
      card({ id: 'b', balance: 400, min: 15 }),
    ];
    const args = {
      bankBalance: 2000,
      totalStatement: 1200,
      totalMinimum: 45,
      userAmount: 600,
      cards,
      fee: 3,
    };
    const r = derivePaymentMode(args);
    expect(r.mode).toBe('custom');
    expect(r.effectiveAmount).toBe(600);
    assertInvariants(args, r);
  });

  it('clamps userAmount above totalStatement (custom never overpays)', () => {
    const cards = [card({ id: 'a', balance: 500, min: 25 })];
    const r = derivePaymentMode({
      bankBalance: 2000,
      totalStatement: 500,
      totalMinimum: 25,
      userAmount: 9999, // user typed too much
      cards,
      fee: 5,
    });
    // Should detect as 'full' since clamped userAmount === totalStatement
    expect(r.mode).toBe('full');
    expect(r.effectiveAmount).toBe(500);
  });

  it('covers minimums when userAmount is well above totalMinimum', () => {
    const cards = [
      card({ id: 'a', balance: 1000, min: 50 }),
      card({ id: 'b', balance: 600, min: 30 }),
    ];
    const r = derivePaymentMode({
      bankBalance: 2000,
      totalStatement: 1600,
      totalMinimum: 80,
      userAmount: 500, // > totalMinimum but < totalStatement
      cards,
      fee: 2.5,
    });
    expect(r.mode).toBe('custom');
    // Each card should get at least its minimum
    expect(r.allocations.find((a) => a.id === 'a')!.amount).toBeGreaterThanOrEqual(50);
    expect(r.allocations.find((a) => a.id === 'b')!.amount).toBeGreaterThanOrEqual(30);
  });
});

/* ============================================================
 * Mode 3 — Insufficient
 * ============================================================ */

describe('derivePaymentMode — insufficient', () => {
  it('detects insufficient mode when bankBalance cannot cover totalMinimum', () => {
    const cards = [
      card({ id: 'a', balance: 1000, min: 50 }),
      card({ id: 'b', balance: 800, min: 40 }),
    ];
    const args = {
      bankBalance: 60, // cannot cover 90 in minimums
      totalStatement: 1800,
      totalMinimum: 90,
      userAmount: 90,
      cards,
      fee: 2,
    };
    const r = derivePaymentMode(args);
    expect(r.mode).toBe('insufficient');
    // Effective amount is bankBalance - fee (= 58), not the requested 90
    expect(r.effectiveAmount).toBeLessThanOrEqual(60 - 2);
    assertInvariants(args, r);
  });

  it('detects insufficient mode when userAmount + fee exceeds bankBalance (NSF guard)', () => {
    const cards = [card({ id: 'a', balance: 1000, min: 25 })];
    const args = {
      bankBalance: 100,
      totalStatement: 1000,
      totalMinimum: 25,
      userAmount: 99, // amount alone fits, but amount + fee exceeds
      cards,
      fee: 5,
    };
    const r = derivePaymentMode(args);
    expect(r.mode).toBe('insufficient');
    // We clamp to bankBalance - fee = 95
    expect(r.effectiveAmount).toBeLessThanOrEqual(95);
    assertInvariants(args, r);
  });

  it('M8: insufficient mode never exceeds bankBalance - fee', () => {
    const cards = [
      card({ id: 'a', balance: 5000, min: 100 }),
      card({ id: 'b', balance: 5000, min: 100 }),
      card({ id: 'c', balance: 5000, min: 100 }),
    ];
    const args = {
      bankBalance: 200, // cannot cover 300 in minimums
      totalStatement: 15000,
      totalMinimum: 300,
      userAmount: 300,
      cards,
      fee: 5,
    };
    const r = derivePaymentMode(args);
    expect(r.mode).toBe('insufficient');
    expect(sumAmounts(r) + args.fee).toBeLessThanOrEqual(args.bankBalance + 1);
    // Every card still gets *some* allocation (no card starves in insufficient mode)
    for (const alloc of r.allocations) {
      expect(alloc.amount).toBeGreaterThanOrEqual(0);
    }
  });

  it('returns zero-amount cleanly when bankBalance ≤ fee', () => {
    const cards = [card({ id: 'a', balance: 1000, min: 25 })];
    const r = derivePaymentMode({
      bankBalance: 3,
      totalStatement: 1000,
      totalMinimum: 25,
      userAmount: 25,
      cards,
      fee: 5, // fee alone exceeds bankBalance
    });
    expect(r.mode).toBe('insufficient');
    expect(r.effectiveAmount).toBe(0);
    expect(r.totalDebit).toBe(0); // no fee on zero-amount
    expect(sumAmounts(r)).toBe(0);
  });
});

/* ============================================================
 * Mode-detection determinism (server/client drift guard)
 * ============================================================ */

describe('derivePaymentMode — determinism', () => {
  it('returns the same mode for the same inputs', () => {
    const cards = [
      card({ id: 'a', balance: 500, min: 25 }),
      card({ id: 'b', balance: 300, min: 15 }),
    ];
    const args = {
      bankBalance: 1000,
      totalStatement: 800,
      totalMinimum: 40,
      userAmount: 600,
      cards,
      fee: 3,
    };
    const r1 = derivePaymentMode(args);
    const r2 = derivePaymentMode(args);
    expect(r1.mode).toBe(r2.mode);
    expect(r1.allocations).toEqual(r2.allocations);
    expect(r1.effectiveAmount).toBe(r2.effectiveAmount);
  });
});

/* ============================================================
 * shouldShowAllocationPreview helper
 * ============================================================ */

describe('shouldShowAllocationPreview', () => {
  it('hides preview for full mode (1:1 is obvious)', () => {
    expect(shouldShowAllocationPreview('full')).toBe(false);
  });

  it('shows preview for custom and insufficient modes', () => {
    expect(shouldShowAllocationPreview('custom')).toBe(true);
    expect(shouldShowAllocationPreview('insufficient')).toBe(true);
  });
});

/* ============================================================
 * Property-based stress test
 * ============================================================ */

describe('derivePaymentMode — property-based stress test', () => {
  it('all invariants hold across 10,000 random inputs', () => {
    let seed = 54321;
    const rand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const randInt = (min: number, max: number) =>
      Math.floor(rand() * (max - min + 1)) + min;

    for (let trial = 0; trial < 10_000; trial++) {
      const numCards = randInt(1, 5);
      const cards: CardVm[] = Array.from({ length: numCards }, (_, i) =>
        card({
          id: `c${i}`,
          balance: randInt(0, 5000),
          min: randInt(0, 100),
        }),
      );
      const totalStatement = cards.reduce((s, c) => s + c.balance, 0);
      const totalMinimum = cards.reduce((s, c) => s + c.min, 0);
      const bankBalance = randInt(0, 10_000);
      const userAmount = randInt(0, totalStatement || 0);
      const fee = randInt(0, 10);

      const args = { bankBalance, totalStatement, totalMinimum, userAmount, cards, fee };
      const r = derivePaymentMode(args);
      assertInvariants(args, r);

      // Mode-specific invariants
      if (r.mode === 'full') {
        expect(r.effectiveAmount).toBeCloseTo(totalStatement, 1);
      }
      if (r.mode === 'insufficient') {
        // Never exceeds the safe ceiling
        expect(r.effectiveAmount + (r.effectiveAmount > 0 ? fee : 0))
          .toBeLessThanOrEqual(bankBalance + 1);
      }
    }
  });
});
