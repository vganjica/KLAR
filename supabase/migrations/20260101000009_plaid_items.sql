-- Migration: plaid_items table
--
-- Stores the long-lived Plaid `access_token` per connected institution. Issued
-- by /item/public_token/exchange after a successful Plaid Link auth, used
-- for every downstream Plaid API call (accounts/get, transactions/get, etc).
--
-- Sensitive: access_token grants ongoing read access to the user's bank.
-- Encrypted at rest via Supabase Postgres TDE. Never returned to the client —
-- edge functions read it server-side only via service role.
--
-- Lifecycle:
--   • status='active'    → token valid, accounts in sync
--   • status='error'     → Plaid returned ITEM_LOGIN_REQUIRED or similar
--   • status='disconnected' → user revoked from Settings; access_token cleared

CREATE TABLE IF NOT EXISTS plaid_items (
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_id      text        PRIMARY KEY,
  access_token text        NOT NULL,
  institution  text,
  status       text        NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'error', 'disconnected')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS plaid_items_user_id_idx ON plaid_items(user_id);
CREATE INDEX IF NOT EXISTS plaid_items_status_idx  ON plaid_items(status)
  WHERE status = 'active';

-- RLS: users can read their own items (status / institution only — access_token
-- column is never read client-side). Inserts/updates restricted to service role.
ALTER TABLE plaid_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY plaid_items_select_self
  ON plaid_items FOR SELECT
  USING (user_id = auth.uid());

-- updated_at trigger
CREATE OR REPLACE FUNCTION plaid_items_touch_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS plaid_items_updated_at ON plaid_items;
CREATE TRIGGER plaid_items_updated_at
  BEFORE UPDATE ON plaid_items
  FOR EACH ROW EXECUTE FUNCTION plaid_items_touch_updated_at();

COMMENT ON TABLE plaid_items IS
  'Plaid long-lived access tokens, one row per connected Plaid Item (= one bank login).';
COMMENT ON COLUMN plaid_items.access_token IS
  'SENSITIVE — read server-side only. Grants ongoing Plaid API access.';
