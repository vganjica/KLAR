// Adapter: HomeDashboardData (backend shape) → DashboardViewModel (what the
// dashboard screen renders). Pure function, no side effects, easy to unit test.
//
// Why a separate file: keeps the screen component free of derivation logic,
// keeps API types canonical, and makes the boundary obvious.

import { Colors } from '@/constants/colors';
import { HomeDashboardData, CreditCard, LoyaltyAccount } from '@/lib/supabase';
import { Banks, getBankConfig, BankId } from '@/constants/banks';

export interface DashboardViewModel {
  velocoins: number;
  hero_total: number;
  cards_count: number;
  points_value: number;
  /** User's intent for this payment session. Defaults to `totalStatement` (Pay In Full). */
  available: number;
  /** Σ statement balances across all connected cards. Pay-In-Full target. */
  totalStatement: number;
  /** Σ minimum payments across all connected cards. Floor for Smart Split. */
  totalMinimum: number;
  banners: { kind: 'red' | 'amber' | 'green'; msg: string; cta: string }[];
  allocation: { id: string; label: string; amount: number; pct: number; color: string }[];
  cards: CardVm[];
  impact: { id: number; label: string; sub: string; value: string; delta?: string; color: string }[];
}

export interface CardVm {
  id: string;
  bankId: BankId | null;  // null when bank_brand isn't in our catalogue
  bank: string;
  bankColor: string;
  name: string;
  last4: string;
  due: string;            // formatted Mon DD
  daysUntilDue: number;   // can be negative (past due)
  min: number;
  balance: number;
  urgency: 'red' | 'amber' | 'green';
}

const MS_DAY = 86_400_000;

export function deriveDashboardViewModel(
  d: HomeDashboardData | null | undefined,
  creditScore: number | null,
  /** User-entered amount they want to pay today. null = use a sane default. */
  userAvailable?: number | null,
): DashboardViewModel {
  if (!d) {
    return emptyViewModel();
  }

  const now = Date.now();

  // Cards
  const cards: CardVm[] = d.credit_cards.map((c) => {
    const dueMs = c.due_date ? new Date(c.due_date).getTime() : null;
    const daysUntilDue = dueMs !== null ? Math.ceil((dueMs - now) / MS_DAY) : 999;
    const urgency: CardVm['urgency'] =
      daysUntilDue <= 3 ? 'red' : daysUntilDue <= 10 ? 'amber' : 'green';
    const dueText = dueMs !== null
      ? new Date(dueMs).toLocaleDateString('en-CA', { month: 'short', day: '2-digit' })
      : '—';

    const bankConfig = getBankConfig(c.bank_brand);
    return {
      id: c.id,
      bankId: bankConfig?.id ?? null,
      bank: bankConfig?.shortName ?? c.bank_brand,
      bankColor: bankConfig?.color ?? Colors.text.secondary,
      name: c.card_name,
      last4: c.last4,
      due: dueText,
      daysUntilDue,
      min: Number(c.min_payment ?? 0),
      balance: Number(c.balance ?? 0),
      urgency,
    };
  }).sort((a, b) => a.daysUntilDue - b.daysUntilDue);

  // Banners — top 2: most-urgent card + nearest-expiring loyalty
  const banners: DashboardViewModel['banners'] = [];
  const mostUrgent = cards.find((c) => c.urgency !== 'green');
  if (mostUrgent) {
    banners.push({
      kind: mostUrgent.urgency,
      msg: `${mostUrgent.bank} ${mostUrgent.name} due in ${Math.max(mostUrgent.daysUntilDue, 0)} day${mostUrgent.daysUntilDue === 1 ? '' : 's'}.`,
      cta: 'Pay now',
    });
  }
  const expiringLoyalty = nearestExpiringLoyalty(d.loyalty_accounts);
  if (expiringLoyalty) {
    const days = Math.ceil((new Date(expiringLoyalty.expiry_date!).getTime() - now) / MS_DAY);
    banners.push({
      kind: days <= 14 ? 'red' : 'amber',
      msg: `${expiringLoyalty.points_balance.toLocaleString()} pts expiring in ${days} days · $${Number(expiringLoyalty.cad_value).toFixed(0)} at risk`,
      cta: 'Protect now',
    });
  }

  // Pay-In-Full is the encouraged default — user pays each card's statement
  // balance with no allocation decisions to make. Smart Split kicks in only
  // when the user enters a custom amount below `totalStatement` or when funds
  // are insufficient.
  //
  // NOTE: `c.balance` is the current balance from Plaid/Flinks. Strictly,
  // Pay-In-Full should target the *statement* balance (excludes post-statement
  // charges to avoid pre-paying). When `credit_cards.statement_balance` ships
  // as a separate column, swap the two reduces below.
  const totalStatement = cards.reduce((s, c) => s + c.balance, 0);
  const totalMinimum = cards.reduce((s, c) => s + c.min, 0);
  const available = Math.max(0, Math.min(userAvailable ?? totalStatement, totalStatement));
  // Allocation preview is only meaningful when the user is paying less than
  // the full statement total; otherwise the screen renders a 1:1 mapping.
  const allocation =
    available < totalStatement ? computeAllocation(cards.slice(0, 3), available) : [];

  // Impact — placeholder until /functions/v1/smart-split-calculate is wired.
  const impact: DashboardViewModel['impact'] = creditScore
    ? [
        { id: 1, label: `Pay $${available} (Smart Split)`, sub: 'Optimized across all debt',
          value: `stays at ${creditScore}`, color: Colors.green },
        { id: 2, label: 'Minimum only', sub: 'Higher utilization',
          value: `drops to ${creditScore - 10}`, delta: '+10 pts', color: Colors.amber },
        { id: 3, label: `Miss ${cards[0]?.bank ?? 'top'} payment`, sub: 'Late payment penalty',
          value: `drops to ${creditScore - 48}`, delta: '+48 pts', color: Colors.red },
      ]
    : [];

  const points_value = d.loyalty_accounts.reduce((s, l) => s + Number(l.cad_value ?? 0), 0);

  return {
    velocoins: d.velocoins_balance,
    hero_total: Math.round(totalStatement + points_value),
    cards_count: cards.length,
    points_value: Math.round(points_value),
    available,
    totalStatement,
    totalMinimum,
    banners,
    allocation,
    cards,
    impact,
  };
}

// Smart Split allocation. Three phases:
//   1. Pay each card's minimum (capped at balance and remaining budget) — urgency-protective.
//   2. Distribute leftover budget proportionally to remaining balance.
//   3. Round to integers using Hamilton's largest-remainder method, capped at balance.
//
// Properties (verified by tests in `__tests__/smart-split.test.ts`):
//   • Sum of allocations ≤ `available` (never overspend the budget).
//   • Each allocation ≤ that card's balance (never overpay a card).
//   • If `available ≥ Σ minimums`, every minimum is fully covered.
//   • If `available < Σ minimums`, minimums are scaled proportionally so all
//     cards still receive *some* protection rather than starving the tail.
//   • Allocations are integers; total drift (sum vs. floor(available)) is
//     distributed to cards with the largest fractional shares.
export function computeAllocation(
  cards: CardVm[],
  available: number,
): DashboardViewModel['allocation'] {
  if (cards.length === 0 || available <= 0) return [];

  // Phase 1 — minimums first.
  // If budget can't cover all minimums, scale them proportionally so every
  // card still gets a partial minimum (better for credit health than zeroing
  // some cards completely).
  const wantedMin = cards.map((c) => Math.min(c.min, c.balance));
  const wantedMinSum = wantedMin.reduce((s, x) => s + x, 0);
  const minScale = wantedMinSum > available ? available / wantedMinSum : 1;
  const minPaid = wantedMin.map((m) => m * minScale);

  let budget = Math.max(0, available - minPaid.reduce((s, x) => s + x, 0));

  // Phase 2 — distribute remainder proportionally to (balance − minPaid).
  const remainingBal = cards.map((c, i) => Math.max(0, c.balance - minPaid[i]));
  const remainingSum = remainingBal.reduce((s, x) => s + x, 0);

  const propPaid = cards.map(() => 0);
  if (remainingSum > 0 && budget > 0) {
    for (let i = 0; i < cards.length; i++) {
      // share is bounded by remainingBal[i], so we never exceed balance.
      propPaid[i] = Math.min(remainingBal[i], (remainingBal[i] / remainingSum) * budget);
    }
  }

  const raw = cards.map((_, i) => minPaid[i] + propPaid[i]);

  // Phase 3 — Hamilton's largest-remainder rounding.
  const floored = raw.map((x) => Math.floor(x));
  const flooredSum = floored.reduce((s, x) => s + x, 0);
  const targetSum = Math.min(Math.floor(available), Math.floor(raw.reduce((s, x) => s + x, 0) + 1e-9));
  let drift = Math.max(0, targetSum - flooredSum);

  const fracOrder = raw
    .map((x, i) => ({ i, frac: x - floored[i] }))
    .sort((a, b) => b.frac - a.frac);

  const result = [...floored];
  for (const { i } of fracOrder) {
    if (drift <= 0) break;
    if (result[i] + 1 > cards[i].balance) continue; // never exceed balance
    result[i] += 1;
    drift -= 1;
  }

  return cards.map((c, i) => ({
    id: c.id,
    label: c.bank,
    amount: result[i],
    pct: available > 0 ? +((result[i] / available) * 100).toFixed(1) : 0,
    color: c.bankColor,
  }));
}

function nearestExpiringLoyalty(items: LoyaltyAccount[]): LoyaltyAccount | null {
  const now = Date.now();
  const candidates = items.filter((l) => {
    if (!l.expiry_date) return false;
    const ms = new Date(l.expiry_date).getTime();
    return ms > now && ms - now < 90 * MS_DAY;
  });
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) =>
    new Date(a.expiry_date!).getTime() - new Date(b.expiry_date!).getTime()
  )[0];
}

function emptyViewModel(): DashboardViewModel {
  return {
    velocoins: 0, hero_total: 0, cards_count: 0, points_value: 0, available: 0,
    totalStatement: 0, totalMinimum: 0,
    banners: [], allocation: [], cards: [], impact: [],
  };
}
