// Deno port of klar/data/paymentMode.ts.
//
// MUST stay byte-for-byte equivalent in logic to the React Native version so
// that server-side recompute always agrees with the client. Any divergence
// here is a bug — payment-init will reject with 422 on mode mismatch.
//
// Self-contained — no imports beyond Deno-safe types — because edge functions
// can't reach into the app's TS path aliases.

export type PaymentMode = 'full' | 'custom' | 'insufficient';

export interface CardLite {
  /** card_id */
  id: string;
  /** statement balance (dollars or cents — engine is unit-agnostic, must match elsewhere) */
  balance: number;
  /** minimum payment */
  min: number;
}

export interface AllocItem {
  id: string;
  amount: number;
  pct: number;
}

export interface ModeArgs {
  bankBalance: number;
  totalStatement: number;
  totalMinimum: number;
  userAmount: number;
  cards: CardLite[];
  fee: number;
}

export interface ModeResult {
  mode: PaymentMode;
  allocations: AllocItem[];
  effectiveAmount: number;
  totalDebit: number;
  reason: string;
}

const EPSILON = 0.5;

/* =============================================================
 * Hamilton's largest-remainder allocator. Mirrors
 * klar/data/dashboardViewModel.ts → computeAllocation().
 * ============================================================= */
export function computeAllocation(cards: CardLite[], available: number): AllocItem[] {
  if (cards.length === 0 || available <= 0) return [];

  const wantedMin = cards.map((c) => Math.min(c.min, c.balance));
  const wantedMinSum = wantedMin.reduce((s, x) => s + x, 0);
  const minScale = wantedMinSum > available ? available / wantedMinSum : 1;
  const minPaid = wantedMin.map((m) => m * minScale);

  let budget = Math.max(0, available - minPaid.reduce((s, x) => s + x, 0));

  const remainingBal = cards.map((c, i) => Math.max(0, c.balance - minPaid[i]));
  const remainingSum = remainingBal.reduce((s, x) => s + x, 0);

  const propPaid = cards.map(() => 0);
  if (remainingSum > 0 && budget > 0) {
    for (let i = 0; i < cards.length; i++) {
      propPaid[i] = Math.min(remainingBal[i], (remainingBal[i] / remainingSum) * budget);
    }
  }

  const raw = cards.map((_, i) => minPaid[i] + propPaid[i]);

  const floored = raw.map((x) => Math.floor(x));
  const flooredSum = floored.reduce((s, x) => s + x, 0);
  const targetSum = Math.min(
    Math.floor(available),
    Math.floor(raw.reduce((s, x) => s + x, 0) + 1e-9),
  );
  let drift = Math.max(0, targetSum - flooredSum);

  const fracOrder = raw
    .map((x, i) => ({ i, frac: x - floored[i] }))
    .sort((a, b) => b.frac - a.frac);

  const result = [...floored];
  for (const { i } of fracOrder) {
    if (drift <= 0) break;
    if (result[i] + 1 > cards[i].balance) continue;
    result[i] += 1;
    drift -= 1;
  }

  return cards.map((c, i) => ({
    id: c.id,
    amount: result[i],
    pct: available > 0 ? +((result[i] / available) * 100).toFixed(1) : 0,
  }));
}

/* =============================================================
 * Mode detection — mirrors klar/data/paymentMode.ts.
 * ============================================================= */
export function derivePaymentMode(args: ModeArgs): ModeResult {
  const { bankBalance, totalStatement, totalMinimum, cards, fee } = args;

  if (cards.length === 0) {
    return {
      mode: 'full',
      allocations: [],
      effectiveAmount: 0,
      totalDebit: 0,
      reason: 'No connected cards.',
    };
  }

  const userAmount = Math.max(0, Math.min(args.userAmount, totalStatement));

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
        ? `Bank balance won't cover all minimums.`
        : `Amount + fee exceeds bank balance.`,
    };
  }

  if (Math.abs(userAmount - totalStatement) < EPSILON) {
    const allocations: AllocItem[] = cards.map((c) => ({
      id: c.id,
      amount: Math.round(c.balance),
      pct: totalStatement > 0 ? +((c.balance / totalStatement) * 100).toFixed(1) : 0,
    }));
    return {
      mode: 'full',
      allocations,
      effectiveAmount: totalStatement,
      totalDebit: totalStatement + fee,
      reason: 'Paying every card in full.',
    };
  }

  const allocations = computeAllocation(cards, userAmount);
  return {
    mode: 'custom',
    allocations,
    effectiveAmount: userAmount,
    totalDebit: userAmount + (userAmount > 0 ? fee : 0),
    reason: `Paying ${userAmount} of ${totalStatement} statement total.`,
  };
}
