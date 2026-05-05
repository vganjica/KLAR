-- KLAR — Security + compliance schema (Sprints 2 + 3)
--
-- Adds:
--   1. device_sessions          — per-device binding, max-session cap
--   2. profiles columns         — marketing_consent_at, payment_authorization_accepted_at,
--                                  email_verified_at, daily/monthly/per-payment limits,
--                                  app_lock_enabled, last_activity_at
--   3. recovery_codes           — single-use codes for SIM-swap / lost-phone recovery
--   4. fraud_signals            — device + IP + velocity collection on sensitive ops
--   5. rail_webhook_events      — durable async confirmations from payment rails
--   6. payment_transactions.cancelled_at + reversed_at columns
--
-- All RLS-enabled with direct user_id equality policies (no subqueries).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. device_sessions — auth-tier device binding
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.device_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  device_id       text not null,                    -- expo-application installationId or generated UUID persisted in SecureStore
  device_name     text,                             -- "Yeshu's iPhone 15"
  os              text,                             -- "ios" | "android" | "web"
  os_version      text,
  app_version     text,
  ip_hash         text,                             -- SHA-256(ip + salt) for forensics without storing IP
  last_seen_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  revoked_at      timestamptz,
  unique (user_id, device_id)
);
create index if not exists device_sessions_user_idx
  on public.device_sessions (user_id, last_seen_at desc);
create index if not exists device_sessions_active_idx
  on public.device_sessions (user_id) where revoked_at is null;

alter table public.device_sessions enable row level security;
create policy "device_sessions_owner_select" on public.device_sessions
  for select using (auth.uid() = user_id);

comment on table public.device_sessions is
  'Per-device session tracking — closes PRODUCT_AUDIT tier 2.1/2.2/2.3 (no device binding, no inactivity timeout, unbounded concurrent sessions). Service role enforces max 5 active per user.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. profiles — consent + limits + lock + activity
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists marketing_consent_at        timestamptz,
  add column if not exists payment_authorization_accepted_at timestamptz,
  add column if not exists email_verified_at           timestamptz,
  add column if not exists app_lock_enabled            boolean not null default false,
  add column if not exists last_activity_at            timestamptz default now(),
  add column if not exists daily_send_limit_cents      bigint not null default 1000000,   -- $10,000/day
  add column if not exists monthly_send_limit_cents    bigint not null default 5000000,   -- $50,000/month
  add column if not exists per_payment_limit_cents     bigint not null default 1500000;   -- $15,000/payment

comment on column public.profiles.marketing_consent_at is
  'CASL — separate explicit opt-in for marketing comms. Distinct from pipeda_consent_at (PIPEDA) and payment_authorization_accepted_at.';
comment on column public.profiles.payment_authorization_accepted_at is
  'User accepted KLAR may move money on their behalf per their per-payment authorisations.';
comment on column public.profiles.email_verified_at is
  'Set when the user clicks the magic-link in the verification email. Null until then.';
comment on column public.profiles.daily_send_limit_cents is
  'Sum of payments today must not exceed. Default $10k. Configurable per user via support / Pro tier.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. recovery_codes — single-use codes for lost-phone recovery
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.recovery_codes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  code_hash       text not null,                    -- SHA-256(code + per-user salt) — code itself never stored
  used_at         timestamptz,
  created_at      timestamptz not null default now(),
  unique (user_id, code_hash)
);
create index if not exists recovery_codes_user_idx
  on public.recovery_codes (user_id) where used_at is null;

alter table public.recovery_codes enable row level security;
create policy "recovery_codes_owner_select" on public.recovery_codes
  for select using (auth.uid() = user_id);

comment on table public.recovery_codes is
  'Hashed single-use recovery codes generated on signup (10 codes). Used to reset phone after SIM-swap or device loss.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. fraud_signals — collected on every sensitive op
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.fraud_signals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  event           text not null,                    -- 'payment.init' | 'login' | 'redeem' | etc.
  device_id       text,
  ip_hash         text,
  geo_country     text,                             -- from cf-ipcountry header if behind Cloudflare
  velocity_count  integer,                          -- # of similar events in last 24h at time of capture
  risk_score      integer,                          -- 0-100; computed by edge fn (placeholder)
  context_json    jsonb,                            -- amount, payment_id, etc. — schemaless extras
  created_at      timestamptz not null default now()
);
create index if not exists fraud_signals_user_event_idx
  on public.fraud_signals (user_id, event, created_at desc);
create index if not exists fraud_signals_high_risk_idx
  on public.fraud_signals (created_at desc) where risk_score >= 70;

alter table public.fraud_signals enable row level security;
-- only service-role can read fraud signals (RLS denies all by default; no select policy needed)

comment on table public.fraud_signals is
  'Device/IP/velocity signals captured at payment-init and other sensitive endpoints. Service-role only — users do not see their own scores.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. rail_webhook_events — durable async payment confirmations
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.rail_webhook_events (
  id              uuid primary key default gen_random_uuid(),
  rail            text not null,                    -- 'mock' | 'vopay' | 'trolley' | etc.
  rail_event_id   text not null,                    -- vendor's event id; for de-dup
  rail_payout_id  text,                             -- correlates to payment_transactions.rail_reference
  payment_id      uuid references public.payment_transactions(id) on delete set null,
  event_type      text,                             -- 'payment.confirmed' | 'leg.failed' | etc.
  payload         jsonb,                            -- raw body for forensics
  signature_ok    boolean,                          -- did we verify the signature?
  processed_at    timestamptz,                      -- null until our handler completed
  received_at     timestamptz not null default now(),
  unique (rail, rail_event_id)
);
create index if not exists rail_webhook_events_payment_idx
  on public.rail_webhook_events (payment_id, received_at desc);
create index if not exists rail_webhook_events_unprocessed_idx
  on public.rail_webhook_events (received_at) where processed_at is null;

-- service-role only (no RLS policies)
alter table public.rail_webhook_events enable row level security;

comment on table public.rail_webhook_events is
  'Durable storage of every webhook from a payment rail. Inserted with INSERT…ON CONFLICT DO NOTHING for dedup. Processor runs async to update payment_allocations.status.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. payment_transactions — cancellation + reversal columns
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.payment_transactions
  add column if not exists cancelled_at timestamptz,
  add column if not exists reversed_at  timestamptz,
  add column if not exists reversal_reason text;

comment on column public.payment_transactions.cancelled_at is
  'Set when payment-cancel succeeds (only valid before any leg has hit submitted).';
comment on column public.payment_transactions.reversed_at is
  'Set when payment-reverse succeeds (post-confirmed reversal — support-gated).';

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. audit_log — extend allowed actions list (documentation, not a constraint)
-- ─────────────────────────────────────────────────────────────────────────────
-- Existing actions: auth.kyc.submit, payment.init, payment.sent, payment.failed,
--                   payment.cancel, account.delete, account.restore
-- Adding (used by Sprint 2/3 code paths):
--   • auth.login.failed
--   • auth.session.revoked
--   • consent.pipeda.granted
--   • consent.casl.granted
--   • consent.payment_authorization.granted
--   • email.verification.sent / .verified
--   • recovery_code.used
--   • payment.partial / .timeout / .reversed
--   • fraud_signal.high_risk_blocked
-- These are free-text so no DDL needed; documenting here so the next session knows.

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Re-grants for the new tables
-- ─────────────────────────────────────────────────────────────────────────────
grant select, insert, update, delete on
  public.device_sessions,
  public.recovery_codes
to service_role;
grant select, insert on public.fraud_signals, public.rail_webhook_events to service_role;
grant select on public.device_sessions, public.recovery_codes to authenticated;
