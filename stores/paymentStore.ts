import { create } from 'zustand';
import { AllocationItem } from '@/lib/supabase';
import { Database } from '@/lib/supabase';
import { PaymentMode } from '@/data/paymentMode';

type CreditCard = Database['public']['Tables']['credit_cards']['Row'];
type BankAccount = { id: string; institution: string; account_name: string | null; balance_current: number | null };

/* =========================================================================
 * Per-leg state machine.
 * pending    — created in payment_allocations, not yet sent to rail
 * submitted  — rail accepted (HTTP 2xx), awaiting webhook confirmation
 * confirmed  — rail webhook says funds delivered to issuer
 * failed     — rail rejected outright (4xx / explicit error)
 * timeout    — no webhook within LEG_TIMEOUT_MS (default 2 min)
 * ========================================================================= */
export type LegStatus = 'pending' | 'submitted' | 'confirmed' | 'failed' | 'timeout';

export interface LegState {
  status: LegStatus;
  /** Rail-provider's reference id (e.g. VoPay payout id) once we have it. */
  railReference?: string;
  /** When status flipped to submitted/confirmed/failed/timeout — for UI sort + diagnostics. */
  updatedAt: number;
  /** Human-readable failure reason if status is failed/timeout. */
  failedReason?: string;
}

/* =========================================================================
 * Aggregate state — derived from leg states and surfaced on success screen.
 * idle        — no payment in flight
 * processing  — at least one leg pending or submitted
 * partial     — at least one confirmed AND at least one failed/timeout
 * completed   — every leg confirmed
 * failed      — every leg failed/timeout (zero confirmed)
 * ========================================================================= */
export type AggregateStatus = 'idle' | 'processing' | 'partial' | 'completed' | 'failed';

interface PaymentState {
  /* ---------- legacy fields (still used by existing pay screens) ---------- */
  availableAmount: number;
  selectedCards: CreditCard[];
  allocations: AllocationItem[];
  sourceBankAccount: BankAccount | null;
  transaction_id: string | null;
  smartSplitUsed: boolean;
  isLowFundsMode: boolean;
  lowFundsMessage: string | null;
  scoreImpact: string;
  optimization_score: number | null;
  interest_saved: number | null;
  total_fee: number | null;
  smartSplitResult: {
    allocations: AllocationItem[];
    total_fee: number;
    optimization_score: number;
    interest_saved: number;
    transaction_id: string;
    smart_split_used: boolean;
    low_funds_mode: boolean;
    low_funds_message: string | null;
    score_impact: string;
  } | null;

  /* ---------- unified-flow fields (Sprint 1 — preferred surface) ---------- */
  /** Which mode the user is operating in for the current session. */
  paymentMode: PaymentMode;
  /** Snapshot of the chosen bank's available balance at session start. Null = not yet read. */
  bankBalance: number | null;
  /** Σ statement balances at session start (snapshot, doesn't drift mid-flow). */
  totalStatement: number;
  /** Σ minimum payments at session start. */
  totalMinimum: number;
  /** Raw slider/input value the user has chosen (≤ totalStatement, ≥ 0). */
  userIntent: number;
  /** Server-issued reference number (KLAR-2026-05-A8F3X9). Surfaced on success + receipts. */
  referenceNumber: string | null;
  /** Per-card execution state. Keyed by credit_cards.id. */
  legStates: Record<string, LegState>;
  /** Derived from legStates whenever a webhook updates one. */
  aggregateStatus: AggregateStatus;
  /** True only after the user passes biometric/passcode for the current session. Resets on every navigation away from review. */
  biometricVerified: boolean;

  /* ---------- legacy setters (kept for compatibility with current screens) ---------- */
  setAvailableAmount: (amount: number) => void;
  setSelectedCards: (cards: CreditCard[]) => void;
  setAllocations: (allocations: AllocationItem[]) => void;
  setSourceBankAccount: (account: BankAccount) => void;
  setTransactionId: (id: string) => void;
  setSmartSplitResult: (result: {
    allocations: AllocationItem[];
    total_fee?: number;
    optimization_score?: number;
    interest_saved?: number;
    transaction_id?: string;
    smart_split_used?: boolean;
    low_funds_mode?: boolean;
    low_funds_message?: string | null;
    score_impact?: string;
  }) => void;
  clearSmartSplitResult: () => void;

  /* ---------- unified-flow setters ---------- */
  setPaymentMode: (mode: PaymentMode) => void;
  setBankBalance: (balance: number | null) => void;
  setTotals: (totals: { totalStatement: number; totalMinimum: number }) => void;
  setUserIntent: (intent: number) => void;
  setReferenceNumber: (ref: string | null) => void;
  /** Set or merge the leg state for one card. Recomputes aggregateStatus. */
  updateLegState: (cardId: string, patch: Partial<LegState>) => void;
  /** Wipe all leg state (used when starting a new payment session). */
  resetLegStates: (cardIds?: string[]) => void;
  setBiometricVerified: (v: boolean) => void;

  /* ---------- session lifecycle ---------- */
  reset: () => void;
}

const initialLegacy = {
  availableAmount: 0,
  selectedCards: [] as CreditCard[],
  allocations: [] as AllocationItem[],
  sourceBankAccount: null,
  transaction_id: null,
  smartSplitUsed: false,
  isLowFundsMode: false,
  lowFundsMessage: null,
  scoreImpact: '',
  optimization_score: null,
  interest_saved: null,
  total_fee: null,
  smartSplitResult: null,
};

const initialUnified = {
  paymentMode: 'full' as PaymentMode,
  bankBalance: null,
  totalStatement: 0,
  totalMinimum: 0,
  userIntent: 0,
  referenceNumber: null,
  legStates: {} as Record<string, LegState>,
  aggregateStatus: 'idle' as AggregateStatus,
  biometricVerified: false,
};

/** Pure helper — given the current leg map, derive the aggregate status.
 *  Exported for tests and for the success screen which may compute it from
 *  fresh server data (e.g. on resume after app kill). */
export function deriveAggregateStatus(legs: Record<string, LegState>): AggregateStatus {
  const states = Object.values(legs).map((l) => l.status);
  if (states.length === 0) return 'idle';
  const confirmed = states.filter((s) => s === 'confirmed').length;
  const terminallyFailed = states.filter((s) => s === 'failed' || s === 'timeout').length;
  const inFlight = states.filter((s) => s === 'pending' || s === 'submitted').length;

  if (inFlight > 0) return 'processing';
  if (confirmed === states.length) return 'completed';
  if (terminallyFailed === states.length) return 'failed';
  return 'partial'; // mix of confirmed + failed/timeout, no in-flight
}

export const usePaymentStore = create<PaymentState>((set, get) => ({
  ...initialLegacy,
  ...initialUnified,

  /* ---- legacy setters ---- */
  setAvailableAmount: (amount) => set({ availableAmount: amount }),
  setSelectedCards: (cards) => set({ selectedCards: cards }),
  setAllocations: (allocations) => set({ allocations }),
  setSourceBankAccount: (account) => set({ sourceBankAccount: account }),
  setTransactionId: (id) => set({ transaction_id: id }),
  setSmartSplitResult: (result) => {
    const shaped = {
      allocations: result.allocations,
      total_fee: result.total_fee ?? 0,
      optimization_score: result.optimization_score ?? 0,
      interest_saved: result.interest_saved ?? 0,
      transaction_id: result.transaction_id ?? '',
      smart_split_used: result.smart_split_used ?? true,
      low_funds_mode: result.low_funds_mode ?? false,
      low_funds_message: result.low_funds_message ?? null,
      score_impact: result.score_impact ?? '',
    };
    set({
      smartSplitResult: shaped,
      allocations: result.allocations,
      smartSplitUsed: shaped.smart_split_used,
      isLowFundsMode: shaped.low_funds_mode,
      lowFundsMessage: shaped.low_funds_message,
      scoreImpact: shaped.score_impact,
      optimization_score: shaped.optimization_score,
      interest_saved: shaped.interest_saved,
      total_fee: shaped.total_fee,
      transaction_id: shaped.transaction_id,
    });
  },
  clearSmartSplitResult: () => set({ smartSplitResult: null }),

  /* ---- unified setters ---- */
  setPaymentMode: (mode) => set({ paymentMode: mode }),
  setBankBalance: (balance) => set({ bankBalance: balance }),
  setTotals: ({ totalStatement, totalMinimum }) => set({ totalStatement, totalMinimum }),
  setUserIntent: (intent) => set({ userIntent: Math.max(0, intent) }),
  setReferenceNumber: (ref) => set({ referenceNumber: ref }),
  setBiometricVerified: (v) => set({ biometricVerified: v }),

  updateLegState: (cardId, patch) => {
    const prev = get().legStates;
    const next: Record<string, LegState> = {
      ...prev,
      [cardId]: {
        ...(prev[cardId] ?? { status: 'pending', updatedAt: Date.now() }),
        ...patch,
        updatedAt: Date.now(),
      },
    };
    set({ legStates: next, aggregateStatus: deriveAggregateStatus(next) });
  },

  resetLegStates: (cardIds) => {
    if (!cardIds || cardIds.length === 0) {
      set({ legStates: {}, aggregateStatus: 'idle' });
      return;
    }
    const fresh: Record<string, LegState> = {};
    for (const id of cardIds) {
      fresh[id] = { status: 'pending', updatedAt: Date.now() };
    }
    set({ legStates: fresh, aggregateStatus: 'processing' });
  },

  reset: () => set({ ...initialLegacy, ...initialUnified }),
}));
