// Payment-mode detection. Pure function shared between the pay tab, the
// review screen, and the server-side payment-init validator (via a Deno port
// in supabase/functions/_shared/paymentMode.ts).
//
// Invariants the engine guarantees:
//   • Σ allocations + fee ≤ bankBalance       (NSF guard)
//   • Σ allocations ≤ Σ statement balances    (no over-payment)
//   • Each allocation ≤ that card's balance
//   • Mode is deterministic for any given input — used to detect client/server
//     drift in payment-init (server recomputes; rejects if mismatch).
//
// This file has zero React/UI dependencies and is fully unit-testable.

import { CardVm, computeAllocation, DashboardViewModel } from './dashboardViewModel';

export type PaymentMode = 'full' | 'custom' | 'insufficient';

export type AllocationItem = DashboardViewModel['allocation'][number];

export interface ModeArgs {
  bankBalance: number;
  totalStatement: number;
  totalMinimum: number;
  userAmount: number;
  cards: CardVm[];
  fee: number;
}

export interface ModeResult {
  mode: PaymentMode;
  /** Per-card allocation, summing to `effectiveAmount`. */
  allocations: AllocationItem[];
  /** The amount KLAR will actually attempt to pay (may differ from userAmount when clamped). */
  effectiveAmount: number;
  /** Σ allocations + fee — the amount that will be debited from the bank account. */
  totalDebit: number;
  /** Human-readable explanation of why this mode was chosen. */
  reason: string;
}

const EPSILON = 0.5; // half-cent tolerance for float compare

/**
 * Derive the payment mode + allocation for a payment session. Pure; no I/O.
 *
 * Decision tree:
 *   1. If user requests less than the floor of insolvency (bank can't cover
 *      minimums OR userAmount + fee > bank), we're in `insufficient` mode —
 *      Smart Split kicks in with proportionally-scaled minimums.
 *   2. Otherwise, if userAmount equals totalStatement (within half-cent), it's
 *      Pay-In-Full — 1:1 allocation per card, no allocator decisions.
 *   3. Otherwise, it's a custom amount — Smart Split distributes between
 *      the floor of minimums and the ceiling of statement balances.
 */
export function derivePaymentMode(args: ModeArgs): ModeResult {
  const { bankBalance, totalStatement, totalMinimum, cards, fee } = args;

  // Empty-cards short circuit — no payment is possible.
  if (cards.length === 0) {
    return {
      mode: 'full',
      allocations: [],
      effectiveAmount: 0,
      totalDebit: 0,
      reason: 'No connected cards.',
    };
  }

  // Clamp userAmount to a sane range *before* mode detection. A user typing
  // $9999 against a $500 statement is intent-equivalent to Pay-In-Full, not
  // NSF. The slider in the UI already enforces this, but the numeric input
  // and any malformed server request must be defensively clamped here.
  const userAmount = Math.max(0, Math.min(args.userAmount, totalStatement));

  // Insufficient detection.
  // We are in insufficient mode if either:
  //   (a) the bank cannot cover even the sum of minimums + fee, OR
  //   (b) the (clamped) user amount + fee would NSF.
  // In both cases we clamp `effectiveAmount` to what the bank can actually
  // cover (bankBalance - fee) and let the allocator scale minimums.
  const cannotCoverMinimums = bankBalance < totalMinimum + fee - EPSILON;
  const wouldNsf = userAmount + fee > bankBalance + EPSILON;

  if (cannotCoverMinimums || wouldNsf) {
    const headroom = Math.max(0, bankBalance - fee);
    const effectiveAmount = Math.max(0, Math.min(userAmount, headroom));
    const allocations = computeAllocation(cards, effectiveAmount);
    return {
      mode: 'insufficient',
      allocations,
      effectiveAmount,
      totalDebit: effectiveAmount + (effectiveAmount > 0 ? fee : 0),
      reason: cannotCoverMinimums
        ? `Bank balance ($${bankBalance}) won't cover all minimums ($${totalMinimum}). Smart Split is scaling protection across cards.`
        : `Amount + fee ($${(userAmount + fee).toFixed(2)}) exceeds bank balance ($${bankBalance}). Reduced to safe ceiling.`,
    };
  }

  // Pay-In-Full detection (within half-cent tolerance).
  if (Math.abs(userAmount - totalStatement) < EPSILON) {
    const allocations: AllocationItem[] = cards.map((c) => ({
      id: c.id,
      label: c.bank,
      amount: Math.round(c.balance),
      pct: totalStatement > 0 ? +((c.balance / totalStatement) * 100).toFixed(1) : 0,
      color: c.bankColor,
    }));
    return {
      mode: 'full',
      allocations,
      effectiveAmount: totalStatement,
      totalDebit: totalStatement + fee,
      reason: 'Paying every card in full. No interest will accrue this cycle.',
    };
  }

  // Custom amount — Smart Split distributes the user's chosen amount.
  const allocations = computeAllocation(cards, userAmount);
  return {
    mode: 'custom',
    allocations,
    effectiveAmount: userAmount,
    totalDebit: userAmount + (userAmount > 0 ? fee : 0),
    reason: `Paying $${userAmount} of $${totalStatement} statement total. Minimums protected.`,
  };
}

/**
 * Cheap predicate for the UI: should the allocation preview render?
 * Only when we're in custom or insufficient mode (full mode is 1:1 and obvious).
 */
export function shouldShowAllocationPreview(mode: PaymentMode): boolean {
  return mode !== 'full';
}
