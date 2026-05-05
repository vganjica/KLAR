-- VELO — Pay rails + bank transactions (Sprint 4C + 4D)

-- ─────────────────────────────────────────────────────────────────────────────
-- bank_transactions — categorised txn data ingested from Flinks Enrich.
-- Powers Insights tab + recommend-ad triggers (rent, mortgage, insurance, etc.)
-- ─────────────────────────────────────────────────────────────────────────────
create table public.bank_transactions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  flinks_connection_id uuid references public.flinks_connections(id) on delete cascade,
  flinks_account_id    text,
  amount          numeric(12,2) not null,         -- negative = debit, positive = credit
  description     text,
  merchant        text,
  category        text,                            -- top-level (Income, Housing, Subscriptions, ...)
  subcategory     text,                            -- detailed (Rent, Mortgage, Streaming, ...)
  is_recurring    boolean not null default false,
  posted_at       date not null,
  created_at      timestamptz not null default now()
);
create index on public.bank_transactions (user_id, posted_at desc);
create index on public.bank_transactions (user_id, category);
create index on public.bank_transactions (user_id, is_recurring) where is_recurring = true;

alter table public.bank_transactions enable row level security;
create policy "txns_owner_select" on public.bank_transactions
  for select using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- payment_allocations — per-card breakdown of a payment_transactions row.
-- Kept separate so we can show "$306 to TD, $204 to Capital One, $170 to BMO"
-- with referential integrity and per-leg status tracking.
-- ─────────────────────────────────────────────────────────────────────────────
create table public.payment_allocations (
  id              uuid primary key default gen_random_uuid(),
  payment_id      uuid not null references public.payment_transactions(id) on delete cascade,
  card_id         uuid not null references public.credit_cards(id) on delete cascade,
  amount          numeric(12,2) not null check (amount >= 0),
  is_minimum      boolean not null default false,
  reason          text,                            -- "Lowest APR", "Min protection", "Utilization balance"
  vopay_leg_ref   text,                            -- per-card VoPay reference
  status          text not null default 'pending'  -- pending | sent | failed
                              check (status in ('pending','sent','failed')),
  created_at      timestamptz not null default now()
);
create index on public.payment_allocations (payment_id);

alter table public.payment_allocations enable row level security;
create policy "alloc_owner_select" on public.payment_allocations
  for select using (
    exists (select 1 from public.payment_transactions pt
            where pt.id = payment_id and pt.user_id = auth.uid())
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- Source-of-truth additions to payment_transactions for the Pay flow.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.payment_transactions add column if not exists source_account_id uuid
  references public.bank_accounts(id) on delete set null;
alter table public.payment_transactions add column if not exists pad_agreement_id text;
alter table public.payment_transactions add column if not exists idempotency_key text unique;

-- Re-grant since this migration adds tables after the public-grants block in init.
grant select, insert, update on public.bank_transactions, public.payment_allocations to service_role;
grant select on public.bank_transactions, public.payment_allocations to authenticated;
