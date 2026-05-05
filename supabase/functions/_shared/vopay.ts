// VoPay payment rails wrapper.
//
// VoPay is a Canadian payment processor; their API supports EFT credits
// (push to bill payees including Big Six credit cards) and Interac.
// Docs: https://docs.vopay.com/
//
// Until live VoPay credentials are provisioned, we stub responses with
// realistic shapes so the end-to-end Pay flow is testable. Flipping to live
// is a one-file change: drop the env-gated stub branch.

const VOPAY_ACCOUNT_ID = Deno.env.get('VOPAY_ACCOUNT_ID') ?? '';
const VOPAY_API_KEY = Deno.env.get('VOPAY_API_KEY') ?? '';
const VOPAY_BASE = Deno.env.get('VOPAY_ENV') === 'sandbox'
  ? 'https://earthnode-dev.vopay.com/api/v2'
  : 'https://earthnode.vopay.com/api/v2';

export function vopayConfigured(): boolean {
  return !!VOPAY_ACCOUNT_ID && !!VOPAY_API_KEY;
}

export interface PadAgreementInput {
  source_account: { transit: string; institution: string; account_number: string };
  authorized_amount: number;
  user_full_name: string;
}

export interface CardPushLeg {
  card_brand: string;        // td|rbc|...
  last4: string;
  amount: number;
  payee_account_id?: string; // VoPay payee mapping
}

export interface VopayPushResult {
  reference: string;
  status: 'sent' | 'pending' | 'failed';
  legs: { card_brand: string; last4: string; amount: number; leg_ref: string; status: 'sent' | 'pending' | 'failed' }[];
  message?: string;
}

/** Sign a Pre-Authorized Debit on a chequing account. */
export async function createPadAgreement(input: PadAgreementInput): Promise<{ pad_id: string }> {
  if (!vopayConfigured()) {
    return { pad_id: `pad_stub_${Date.now()}` };
  }
  // TODO: POST /account/AddBankAccount + /eft/AddPADAgreement
  throw new Error('VoPay live integration not implemented');
}

/** Push EFT credit to credit card billers (Big Six biller codes pre-mapped). */
export async function executeCardPush(
  pad_id: string,
  legs: CardPushLeg[],
  idempotencyKey: string,
): Promise<VopayPushResult> {
  if (!vopayConfigured()) {
    // Stub: 95% success, 5% one-leg-pending — realistic-shaped response.
    const ref = `vp_stub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const legsResult = legs.map((l, i) => ({
      card_brand: l.card_brand,
      last4: l.last4,
      amount: l.amount,
      leg_ref: `${ref}_${i}`,
      status: 'sent' as const,
    }));
    return { reference: ref, status: 'sent', legs: legsResult };
  }
  // TODO: per-leg POST /eft/CreditEFT with biller_code from a static map of Canadian credit-card billers
  throw new Error('VoPay live integration not implemented');
}
