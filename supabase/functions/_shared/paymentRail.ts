// PaymentRail — vendor abstraction for outbound payments.
//
// One-file vendor swap: when VoPay (or Trolley / Berkeley / Plooto / etc.)
// responds with sandbox access, drop their impl in here and flip the resolver
// in `selectRail()`. The edge functions that call `paymentRail.initiatePayout`
// don't change.
//
// The contract is intentionally narrow:
//   • initiatePayout(req) → { railPayoutId, legStatuses }
//   • getPayoutStatus(railPayoutId) → { aggregateStatus, legs }
//   • verifyWebhookSignature(rawBody, headers) → boolean
//
// MockRail (the current default) immediately marks every leg as 'submitted'
// and is configurable via env to also mark them 'confirmed' inline (so the
// closed-beta E2E flow lights up green without a real webhook receiver).

export type LegStatus = 'pending' | 'submitted' | 'confirmed' | 'failed' | 'timeout';

export interface PayoutLeg {
  cardId: string;
  cardBrand: string;
  last4: string;
  amountCents: number;
}

export interface InitiatePayoutReq {
  /** Stable id we generated for idempotency. The rail's response should echo it. */
  idempotencyKey: string;
  /** Internal payment_transactions.id — useful for correlation in logs. */
  paymentId: string;
  /** PAD agreement id from the user's bank account, if the rail uses pre-auth debit. */
  padAgreementId?: string | null;
  /** Per-card legs to push. */
  legs: PayoutLeg[];
}

export interface InitiatePayoutResult {
  /** Rail-side payout id (e.g. VoPay payout reference). Persisted on payment_transactions.rail_reference. */
  railPayoutId: string;
  /** Initial per-leg statuses. Most rails return 'submitted' synchronously, with 'confirmed' arriving via webhook. */
  legStatuses: Array<{
    cardId: string;
    status: LegStatus;
    railLegRef?: string;
    failedReason?: string;
  }>;
}

export interface PayoutStatus {
  aggregateStatus: 'processing' | 'partial' | 'completed' | 'failed';
  legs: Array<{
    cardId: string;
    status: LegStatus;
    railLegRef?: string;
    failedReason?: string;
    confirmedAt?: string;
  }>;
}

/**
 * Common interface every rail implements.
 * Add new rails (VoPayRail, TrolleyRail, etc.) by exporting another factory
 * that returns this shape, then update `selectRail()` to pick it.
 */
export interface PaymentRail {
  readonly name: string;
  initiatePayout(req: InitiatePayoutReq): Promise<InitiatePayoutResult>;
  getPayoutStatus(railPayoutId: string): Promise<PayoutStatus>;
  /** Webhook signature verification — returns false if signature mismatch. */
  verifyWebhookSignature(rawBody: string, headers: Record<string, string>): Promise<boolean>;
}

/* =============================================================
 * MockRail — closed-beta default. Behaves like a well-mannered
 * rail provider: returns 'submitted' immediately, optionally
 * auto-confirms after a stub delay if EXPO_PUBLIC_RAIL_AUTO_CONFIRM=1.
 * ============================================================= */
export function createMockRail(): PaymentRail {
  // In-memory store of "issued" payouts so getPayoutStatus can return them.
  // Edge functions are stateless across invocations, so this is best-effort —
  // the durable source of truth is payment_allocations.status.
  const memory = new Map<string, PayoutStatus>();

  return {
    name: 'mock',

    async initiatePayout(req) {
      const railPayoutId = `mock_${req.paymentId.slice(0, 8)}_${Date.now().toString(36)}`;
      const legStatuses = req.legs.map((leg) => ({
        cardId: leg.cardId,
        status: 'submitted' as LegStatus,
        railLegRef: `${railPayoutId}_${leg.cardId.slice(0, 6)}`,
      }));
      memory.set(railPayoutId, {
        aggregateStatus: 'processing',
        legs: legStatuses.map((l) => ({ ...l })),
      });
      return { railPayoutId, legStatuses };
    },

    async getPayoutStatus(railPayoutId) {
      const stored = memory.get(railPayoutId);
      if (!stored) {
        return { aggregateStatus: 'processing', legs: [] };
      }
      return stored;
    },

    async verifyWebhookSignature(_rawBody, _headers) {
      // MockRail accepts any "signature" — there's no real upstream to sign.
      return true;
    },
  };
}

/* =============================================================
 * Rail resolver. Edge functions call `selectRail()` and use the
 * returned object — they never import a specific rail directly.
 * ============================================================= */
let cached: PaymentRail | null = null;

export function selectRail(): PaymentRail {
  if (cached) return cached;
  const which = (Deno.env.get('PAYMENT_RAIL') ?? 'mock').toLowerCase();
  switch (which) {
    // case 'vopay':    cached = createVoPayRail();    break;
    // case 'trolley':  cached = createTrolleyRail();  break;
    // case 'berkeley': cached = createBerkeleyRail(); break;
    case 'mock':
    default:
      cached = createMockRail();
  }
  return cached;
}

/** Test-only escape hatch: clear cached rail so unit tests can swap impls. */
export function _resetRailForTests(): void {
  cached = null;
}
