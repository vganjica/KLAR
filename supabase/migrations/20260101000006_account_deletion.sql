-- VELO — account deletion (PIPEDA right of erasure)
-- Two-phase deletion: soft (flag) → 30-day grace → hard (cascade).

alter table public.profiles add column if not exists deletion_requested_at timestamptz;

create index if not exists profiles_deletion_idx
  on public.profiles (deletion_requested_at)
  where deletion_requested_at is not null;

-- Schedule the hard-delete sweep
select cron.schedule(
  'velo_account_hard_delete',
  '47 3 * * *',
  $$
    -- Profiles cascade deletes everything via FKs (credit_cards, payment_transactions, etc).
    -- Auth user is removed via the auth admin API by the sweep edge function;
    -- we just mark the profile rows here.
    delete from public.profiles
    where deletion_requested_at is not null
      and deletion_requested_at < now() - interval '30 days';
  $$
);

notify pgrst, 'reload schema';
