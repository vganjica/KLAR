import { USE_MOCK } from '@/constants/dev';
// KLAR public API surface for the app.
//
// Architecture:
//   - Mutations + sensitive auth → edge functions via callFn() (BFF pattern)
//   - Read-only queries → Supabase REST under RLS (auth.uid())
//   - Aggregations → Postgres RPC (get_home_dashboard) for atomic snapshots
//
// Screens import from here only. They never reach `supabase.from(...)` directly.

import { Session } from '@supabase/supabase-js';
import { supabase, HomeDashboardData, AllocationItem, CreditCard, Profile } from './supabase';
import { callFn } from './api-client';

// ── Auth ───────────────────────────────────────────────────────────────────────
//
// Both endpoints are mutating but intentionally do NOT use idempotency keys —
// the user expects a fresh code each time they tap "send", and replaying a verify
// is not safe. Rate-limit + lockout in the edge function carry the abuse story.

export async function sendOtp(phone: string): Promise<void> {
  await callFn<{ ok: true }>('auth-otp-send', { phone }, { mutating: true, maxRetries: 0 });
}

export async function verifyOtp(
  phone: string,
  code: string,
): Promise<{ session: Session; profile_exists: boolean }> {
  const res = await callFn<{ session: Session; profile_exists: boolean }>(
    'auth-otp-verify',
    { phone, code },
    { mutating: true, maxRetries: 0 },
  );
  // Hydrate the supabase-js client so subsequent RLS reads work.
  await supabase.auth.setSession({
    access_token: res.session.access_token,
    refresh_token: res.session.refresh_token,
  });
  return res;
}

// ── Home Dashboard (atomic snapshot via RPC) ───────────────────────────────────

export async function fetchHomeDashboard(userId: string): Promise<HomeDashboardData> {
  const { data, error } = await supabase.rpc('get_home_dashboard', { p_user_id: userId });
  if (error) throw error;
  return data as HomeDashboardData;
}

// ── Profile reads ──────────────────────────────────────────────────────────────

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Profile updates from onboarding screens (name, province, push token, etc.).
 * RLS allows owner-update on profiles, so this can stay client-side.
 * Sensitive fields (phone, kyc_complete) are NOT updatable from here — those
 * change only through dedicated edge functions.
 */
export async function updateProfile(
  userId: string,
  fields: Partial<Pick<Profile, 'full_name' | 'province' | 'postal_code' | 'city' | 'street_address' | 'date_of_birth' | 'goals' | 'expo_push_token' | 'onboarding_complete'>>,
): Promise<void> {
  const { error } = await supabase.from('profiles').update(fields).eq('id', userId);
  if (error) throw error;
}

// ── Credit Cards (read) ────────────────────────────────────────────────────────

export async function fetchUserCards(userId: string): Promise<CreditCard[]> {
  const { data, error } = await supabase
    .from('credit_cards')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('due_date', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return data ?? [];
}

// ── Smart Split (compute, no side effects) ─────────────────────────────────────

export interface SmartSplitResult {
  allocations: AllocationItem[];
  total_allocated: number;
  total_fee: number;
  optimization_score: number;
  interest_saved: number;
  transaction_id: string;
  score_impact: string;
  low_funds_mode: boolean;
  low_funds_message: string | null;
  smart_split_used: boolean;
}

export async function calculateSmartSplit(
  userId: string,
  availableAmount: number,
  cardIds: string[],
): Promise<SmartSplitResult> {
  return callFn<SmartSplitResult>(
    'smart-split-calculate',
    { user_id: userId, available_amount: availableAmount, card_ids: cardIds },
    { mutating: false },
  );
}

// ── KLAR Coins ──────────────────────────────────────────────────────────────────

export async function fetchVelocoinsBalance(userId: string): Promise<number> {
  const { data, error } = await supabase
    .from('velocoins_ledger')
    .select('amount')
    .eq('user_id', userId);
  if (error) throw error;
  return (data ?? []).reduce((sum, r: { amount: number }) => sum + r.amount, 0);
}

// ── PIPEDA — data export + account deletion ───────────────────────────────────

export async function exportAccountData(): Promise<unknown> {
  return callFn<unknown>('account-data-export', {}, { mutating: true, maxRetries: 0, timeoutMs: 30_000 });
}

export async function requestAccountDeletion(reason?: string): Promise<{
  ok: true; deletion_scheduled_at: string; hard_delete_at: string; already_scheduled?: boolean;
}> {
  return callFn('account-delete', { confirm: 'DELETE', reason }, { mutating: true, maxRetries: 0 });
}

// ── KYC submit ────────────────────────────────────────────────────────────────

export interface KycSubmitInput {
  first_name: string;
  last_name: string;
  dob: string;          // YYYY-MM-DD
  unit?: string;
  street: string;
  city: string;
  postal: string;
  province: string;     // 2-letter code
}

export async function submitKyc(input: KycSubmitInput): Promise<{ ok: true }> {
  // Mock mode: skip the edge function (which may not be deployed in dev) and
  // simulate a 250ms latency. Real KYC validation runs server-side in prod.
  if (USE_MOCK) {
    await new Promise((r) => setTimeout(r, 250));
    return { ok: true };
  }
  return callFn<{ ok: true }>('auth-kyc-submit', input, { mutating: true, maxRetries: 0 });
}

// ── Credit score (Equifax) ────────────────────────────────────────────────────

export interface CreditScoreResponse {
  score: number;
  change_30d: number;
  bureau: 'equifax' | 'transunion';
  source: 'live' | 'mock' | 'cached';
}

export async function fetchCreditScoreLive(): Promise<CreditScoreResponse> {
  return callFn<CreditScoreResponse>('credit-score-fetch', {}, { mutating: true, maxRetries: 0 });
}

// ── Pay flow (init → execute) ─────────────────────────────────────────────────

export interface PaymentAllocationInput {
  card_id: string;
  amount: number;
  is_minimum?: boolean;
  reason?: string;
}

export interface PaymentInitResult {
  payment: {
    id: string;
    status: string;
    total_amount: number;
    fee: number;
    score_impact: string;
    allocation_count: number;
  };
}

export interface PaymentExecuteResult {
  payment: {
    id: string;
    status: 'sent' | 'processing' | 'failed';
    total_amount: number;
    fee: number;
    vopay_ref: string | null;
    sent_at: string | null;
    score_impact: string;
    allocations: {
      card_id: string;
      amount: number;
      status: 'sent' | 'pending' | 'failed';
      vopay_leg_ref: string | null;
      credit_cards: { bank_brand: string; last4: string; card_name: string } | null;
    }[];
  };
}

export async function initPayment(
  amount: number,
  allocations: PaymentAllocationInput[],
  opts: { sourceAccountId?: string; smartSplitUsed?: boolean; idempotencyKey: string },
): Promise<PaymentInitResult> {
  return callFn<PaymentInitResult>(
    'payment-init',
    {
      amount,
      allocations,
      source_account_id: opts.sourceAccountId,
      smart_split_used: !!opts.smartSplitUsed,
    },
    { mutating: true, idempotencyKey: opts.idempotencyKey, maxRetries: 0, timeoutMs: 20_000 },
  );
}

export async function executePayment(
  paymentId: string,
  idempotencyKey: string,
): Promise<PaymentExecuteResult> {
  return callFn<PaymentExecuteResult>(
    'payment-execute',
    { payment_id: paymentId },
    { mutating: true, idempotencyKey, maxRetries: 0, timeoutMs: 30_000 },
  );
}

// ── Flinks (bank connect + ingest) ────────────────────────────────────────────

export interface FlinksAuthorize {
  iframe_url: string;
  redirect_uri: string;
}

export interface FlinksIngestResult {
  connection_id: string;
  institution: string;
  cards: number;
  accounts: number;
  profile_prefill: { first_name: string | null; last_name: string | null };
}

export async function getFlinksIframeUrl(): Promise<FlinksAuthorize> {
  return callFn<FlinksAuthorize>('flinks-authorize', {}, { mutating: false });
}

export async function ingestFlinksLogin(login_id: string, institution: string): Promise<FlinksIngestResult> {
  return callFn<FlinksIngestResult>(
    'flinks-ingest',
    { login_id, institution },
    { mutating: true, maxRetries: 0, timeoutMs: 30_000 },
  );
}

// ── Plaid (vendor-agnostic bank-connect) ─────────────────────────────────────
// Same shape as Flinks results so the mobile component is one code path.

export type BankConnectProvider = 'plaid' | 'flinks';

export interface BankConnectInit {
  /** Plaid `link_token` or Flinks `iframe_url`. */
  token: string;
  provider: BankConnectProvider;
}

export interface BankConnectResult {
  accounts: number;
  cards: number;
  institution: string;
  profile_prefill?: { first_name: string | null; last_name: string | null };
}

export async function initBankConnect(): Promise<BankConnectInit> {
  if (USE_MOCK) {
    await new Promise((r) => setTimeout(r, 200));
    return { token: 'link-sandbox-mock-token', provider: 'plaid' };
  }
  return callFn<BankConnectInit>('bank-connect-init', {}, { mutating: true });
}

export async function exchangeBankConnect(
  publicToken: string,
  institution: string = 'Bank',
): Promise<BankConnectResult> {
  if (USE_MOCK) {
    await new Promise((r) => setTimeout(r, 400));
    return {
      accounts: 1,
      cards: 3,
      institution,
      profile_prefill: { first_name: 'Alex', last_name: 'Demo' },
    };
  }
  return callFn<BankConnectResult>(
    'bank-connect-exchange',
    { public_token: publicToken, institution },
    { mutating: true, maxRetries: 0, timeoutMs: 30_000 },
  );
}

// ── Store / Redemptions ───────────────────────────────────────────────────────

export interface StoreItem {
  id: string;
  sku: string;
  category: 'pro_feature' | 'bill_credit' | 'gift_card' | 'partner_offer' | 'featured';
  title: string;
  subtitle: string | null;
  description: string | null;
  cost_vc: number;
  cad_value: number | null;
  tag: string | null;
  icon: string;
  accent_color: string | null;
  inventory_total: number | null;
  one_per_user: boolean;
  effective_days: number | null;
  sort_order: number;
}

export interface RedemptionResult {
  redemption: {
    id: string;
    status: 'fulfilled' | 'pending' | 'failed';
    fulfillment: {
      kind: 'bill_credit' | 'pro_feature' | 'gift_card' | 'unknown';
      code?: string;
      cad_value?: number;
      expires_at?: string | null;
      sku?: string;
      instruction?: string;
    };
    balance_after: number;
    item: { title: string; subtitle: string | null; icon: string; accent_color: string | null; cad_value: number | null };
  };
}

export async function fetchStoreItems(): Promise<StoreItem[]> {
  const { data, error } = await supabase
    .from('store_items')
    .select('*')
    .eq('status', 'active')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function redeemItem(itemId: string, idempotencyKey: string): Promise<RedemptionResult> {
  return callFn<RedemptionResult>(
    'redeem-velocoins',
    { item_id: itemId },
    { mutating: true, idempotencyKey, maxRetries: 0, timeoutMs: 20_000 },
  );
}

// ── Recommended Ads (financial recommendations, FCAC-disclosed) ───────────────

export interface RecommendedAd {
  id: string;
  partner_name: string;
  category: 'credit_card' | 'balance_transfer' | 'investment' | 'mortgage' | 'insurance' | 'credit_building';
  headline: string;
  subheadline: string;
  offer_detail: string | null;
  cta_text: string;
  cta_url: string;
  partner_logo_color: string | null;
  partner_logo_initial: string | null;
  disclosure: string;
}

export async function getRecommendedAd(): Promise<RecommendedAd | null> {
  const res = await callFn<{ ad: RecommendedAd | null }>('recommend-ad', {}, { mutating: false });
  return res.ad;
}

export async function trackAdEvent(
  ad_id: string,
  kind: 'click' | 'dismiss' | 'convert',
  metadata?: Record<string, unknown>,
): Promise<void> {
  await callFn('track-ad-event', { ad_id, kind, metadata }, { mutating: true, maxRetries: 0 });
}

export async function fetchVelocoinsHistory(userId: string, limit = 20) {
  const { data, error } = await supabase
    .from('velocoins_ledger')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}
