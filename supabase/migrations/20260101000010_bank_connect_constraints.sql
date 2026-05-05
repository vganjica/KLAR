-- Migration: bank-connect upsert constraints
--
-- The bank-connect-exchange edge function upserts bank_accounts and
-- credit_cards on (user_id, last4, bank_brand) — same physical card
-- reconnected by the same user should not create a duplicate row.
-- Postgres needs a unique index/constraint to support this UPSERT pattern.
--
-- Also: clarifies that credit_cards.balance is the LAST REPORTED statement
-- balance (Flinks "Current" balance with MostRecentCached:true). Adds a
-- comment + a `last_statement_at` timestamp for freshness signaling.

-- 1. bank_accounts unique on (user_id, last4, bank_brand)
ALTER TABLE public.bank_accounts
  DROP CONSTRAINT IF EXISTS bank_accounts_user_last4_brand_key;
ALTER TABLE public.bank_accounts
  ADD CONSTRAINT bank_accounts_user_last4_brand_key
  UNIQUE (user_id, last4, bank_brand);

-- 2. credit_cards unique on (user_id, last4, bank_brand)
ALTER TABLE public.credit_cards
  DROP CONSTRAINT IF EXISTS credit_cards_user_last4_brand_key;
ALTER TABLE public.credit_cards
  ADD CONSTRAINT credit_cards_user_last4_brand_key
  UNIQUE (user_id, last4, bank_brand);

-- 3. Add statement-balance freshness signal
ALTER TABLE public.credit_cards
  ADD COLUMN IF NOT EXISTS last_statement_at timestamptz;

COMMENT ON COLUMN public.credit_cards.balance IS
  'Last reported statement balance from the issuer. Source: Flinks Current balance with MostRecentCached:true (refreshed monthly+).';
COMMENT ON COLUMN public.credit_cards.last_statement_at IS
  'When credit_cards.balance was last refreshed from the issuer. NULL = never synced.';
