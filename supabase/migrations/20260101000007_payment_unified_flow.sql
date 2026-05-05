-- KLAR — Unified payment flow (Sprint 1, Day 1)
--
-- Adds the schema needed for the three-mode payment flow (full / custom /
-- insufficient), per-leg state machine, partial-success tracking, and
-- reference numbers. Idempotency hardening uses the existing
-- `public.idempotency_keys` table from 20260101000001_auth_attempts.sql.
--
-- Backwards-compatible: existing rows are backfilled with sensible defaults
-- so the legacy pay flow keeps working until the new UI ships.

-- ─────────────────────────────────────────────────────────────────────────────
-- payment_transactions — add unified-flow columns.
-- ─────────────────────────────────────────────────────────────────────────────

-- Which mode the user was in when this payment was initiated. Used for
-- audit, analytics, and to detect client/server drift in payment-init.
alter table public.payment_transactions
  add column if not exists mode text
    check (mode in ('full', 'custom', 'insufficient'));

-- Human-readable receipt id surfaced to the user (e.g. KLAR-2026-05-A8F3X9).
-- Server-issued at payment-init; immutable once set.
alter table public.payment_transactions
  add column if not exists reference_number text unique;

-- Snapshot of the user's bank balance at the moment we accepted the request.
-- For audit trail (proves we checked) and for forensics if a payment NSFs
-- despite passing validation (Plaid lag).
alter table public.payment_transactions
  add column if not exists bank_balance_at_request numeric(12, 2);

-- Aggregate status across all legs. Computed from payment_allocations.status
-- whenever a leg transitions; surfaced on success screen + receipts.
alter table public.payment_transactions
  add column if not exists aggregate_status text not null default 'processing'
    check (aggregate_status in ('processing', 'partial', 'completed', 'failed'));

create index if not exists payment_transactions_aggregate_status_idx
  on public.payment_transactions (user_id, aggregate_status, created_at desc);

create index if not exists payment_transactions_reference_idx
  on public.payment_transactions (reference_number)
  where reference_number is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- payment_allocations — widen status enum, add per-leg metadata.
-- ─────────────────────────────────────────────────────────────────────────────

-- The legacy enum was ('pending', 'sent', 'failed'). The new state machine
-- is ('pending', 'submitted', 'confirmed', 'failed', 'timeout'). We migrate
-- legacy 'sent' rows to 'confirmed' (semantically equivalent for v1) and
-- drop+recreate the constraint.
alter table public.payment_allocations
  drop constraint if exists payment_allocations_status_check;

update public.payment_allocations
  set status = 'confirmed'
  where status = 'sent';

alter table public.payment_allocations
  add constraint payment_allocations_status_check
  check (status in ('pending', 'submitted', 'confirmed', 'failed', 'timeout'));

-- Rail-provider-agnostic reference (replaces vendor-named vopay_leg_ref over
-- time; kept both for compatibility while we migrate).
alter table public.payment_allocations
  add column if not exists rail_reference text;

-- Human-readable reason a leg failed/timeout. Populated by the rail webhook
-- handler or the timeout sweeper.
alter table public.payment_allocations
  add column if not exists failed_reason text;

-- When this leg's status last changed. Used by the timeout sweeper to find
-- legs stuck in 'submitted' beyond LEG_TIMEOUT_MS.
alter table public.payment_allocations
  add column if not exists updated_at timestamptz not null default now();

-- Trigger: keep updated_at fresh on every status change (and any other write).
create or replace function public.payment_allocations_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists payment_allocations_touch on public.payment_allocations;
create trigger payment_allocations_touch
  before update on public.payment_allocations
  for each row execute function public.payment_allocations_touch_updated_at();

-- Denormalised user_id — the Tier 6 fix. RLS currently does an EXISTS
-- subquery on payment_transactions for every row. With user_id directly on
-- payment_allocations, the policy becomes a simple equality check.
alter table public.payment_allocations
  add column if not exists user_id uuid references public.profiles(id) on delete cascade;

-- Backfill from the parent transaction.
update public.payment_allocations pa
   set user_id = pt.user_id
  from public.payment_transactions pt
 where pa.user_id is null
   and pt.id = pa.payment_id;

-- After backfill, make it required for new rows.
alter table public.payment_allocations
  alter column user_id set not null;

-- Replace the EXISTS-subquery RLS with a direct equality policy.
drop policy if exists "alloc_owner_select" on public.payment_allocations;
create policy "alloc_owner_select" on public.payment_allocations
  for select using (auth.uid() = user_id);

-- Indexes for the Tier 6 scale fixes.
create index if not exists payment_allocations_user_created_idx
  on public.payment_allocations (user_id, created_at desc);

create index if not exists payment_allocations_card_idx
  on public.payment_allocations (card_id);

create index if not exists payment_allocations_status_idx
  on public.payment_allocations (status, updated_at)
  where status in ('pending', 'submitted');  -- partial index — speeds the timeout sweeper

-- ─────────────────────────────────────────────────────────────────────────────
-- audit_log — add the composite index flagged in PRODUCT_AUDIT.md tier 6.
-- ─────────────────────────────────────────────────────────────────────────────
create index if not exists audit_log_user_action_created_idx
  on public.audit_log (user_id, action, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- Backfill aggregate_status on existing payment_transactions rows.
-- Map legacy `status` to the new aggregate_status column.
-- ─────────────────────────────────────────────────────────────────────────────
update public.payment_transactions
   set aggregate_status = case
     when status = 'sent' then 'completed'
     when status = 'failed' then 'failed'
     else 'processing'
   end
 where aggregate_status = 'processing'
   and status is not null;

-- Backfill mode for existing rows — they predate the unified flow, mark as 'custom'.
update public.payment_transactions
   set mode = 'custom'
 where mode is null;

-- ─────────────────────────────────────────────────────────────────────────────
-- Comments on columns — surfaces schema intent in DB tools and docs.
-- ─────────────────────────────────────────────────────────────────────────────
comment on column public.payment_transactions.mode is
  'Payment mode at init: full = pay every statement balance, custom = user-chosen amount, insufficient = bank cannot cover minimums.';
comment on column public.payment_transactions.reference_number is
  'Server-issued human-readable receipt id (e.g. KLAR-2026-05-A8F3X9). Immutable.';
comment on column public.payment_transactions.bank_balance_at_request is
  'Snapshot of source bank account available balance at payment-init time. Audit + NSF forensics.';
comment on column public.payment_transactions.aggregate_status is
  'Derived from per-leg payment_allocations.status. processing | partial | completed | failed.';
comment on column public.payment_allocations.rail_reference is
  'Rail-provider-agnostic leg reference (replaces vendor-named vopay_leg_ref over time).';
comment on column public.payment_allocations.user_id is
  'Denormalised from payment_transactions for RLS performance — direct equality on auth.uid().';
