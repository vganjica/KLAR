// Gather signals about a user from their financial data, for ad-rule eval.
// Signals are NEVER returned to the client. Only the chosen ad is.
//
// Missing data ⇒ field is null/false; rules referencing it evaluate to false.

import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

export interface UserSignals {
  // demographics
  age: number | null;
  province: string | null;

  // credit cards
  card_count: number;
  max_card_apr: number;
  max_card_balance: number;
  any_card_zero_rewards: boolean;

  // credit
  credit_score: number | null;

  // accounts
  has_investment_account: boolean;
  has_mortgage_txns: boolean;
  has_insurance_txns: boolean;
  has_rental_txns: boolean;

  // tfsa estimate
  tfsa_room_cad: number;
}

export async function gatherUserSignals(admin: SupabaseClient, userId: string): Promise<UserSignals> {
  const [profileR, cardsR, scoreR, banksR] = await Promise.all([
    admin.from('profiles').select('date_of_birth, province').eq('id', userId).maybeSingle(),
    admin.from('credit_cards').select('apr, balance, status').eq('user_id', userId).eq('status', 'active'),
    admin.from('credit_scores').select('score').eq('user_id', userId).order('fetched_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('bank_accounts').select('account_type').eq('user_id', userId).eq('status', 'active'),
  ]);

  const cards = cardsR.data ?? [];
  const banks = banksR.data ?? [];

  const dob = profileR.data?.date_of_birth ?? null;
  const age = dob ? computeAge(dob) : null;

  // Heuristics — replace with real txn-pattern detection once Flinks ingest is live.
  // For now: presence of an investment-flagged bank account = has_investment_account.
  // Mortgage / insurance / rental detection requires merchant-categorised txns; default false.
  const has_investment_account = banks.some((b: { account_type: string }) =>
    /tfsa|rrsp|invest|wealth/i.test(b.account_type)
  );

  // TFSA room: rough estimate. Real version pulls CRA-reported room (out of scope v1).
  // For demo: assume 18+ Canadian = $7k/year × min(years_since_18, 5) - $0 contributed.
  let tfsa_room_cad = 0;
  if (age !== null && age >= 18) {
    tfsa_room_cad = Math.min(5, age - 18) * 7000;
  }

  return {
    age,
    province: profileR.data?.province ?? null,

    card_count: cards.length,
    max_card_apr: cards.length ? Math.max(...cards.map((c: { apr: number }) => Number(c.apr ?? 0))) : 0,
    max_card_balance: cards.length ? Math.max(...cards.map((c: { balance: number }) => Number(c.balance ?? 0))) : 0,
    any_card_zero_rewards: false, // requires card_metadata.rewards_rate; not in v1 schema

    credit_score: scoreR.data?.score ?? null,

    has_investment_account,
    has_mortgage_txns: false,
    has_insurance_txns: false,
    has_rental_txns: false,

    tfsa_room_cad,
  };
}

function computeAge(dob: string): number | null {
  const m = dob.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const md = now.getUTCMonth() - d.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
