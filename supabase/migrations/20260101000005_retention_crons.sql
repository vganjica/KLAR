-- VELO — data retention crons (PIPEDA + storage hygiene)
-- Requires Supabase pg_cron extension (enabled by default on Supabase Cloud).

create extension if not exists pg_cron with schema extensions;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Idempotency keys — TTL 24h
-- ─────────────────────────────────────────────────────────────────────────────
select cron.schedule(
  'velo_idempotency_cleanup',
  '17 3 * * *',                       -- daily 03:17 UTC (off-peak for ca-central-1)
  $$ delete from public.idempotency_keys where created_at < now() - interval '24 hours' $$
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. auth_attempts — keep 90 days for fraud forensics, then drop
-- ─────────────────────────────────────────────────────────────────────────────
select cron.schedule(
  'velo_auth_attempts_cleanup',
  '23 3 * * *',
  $$ delete from public.auth_attempts where created_at < now() - interval '90 days' $$
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. ad_impressions — keep 180 days for partner billing reconciliation
-- ─────────────────────────────────────────────────────────────────────────────
select cron.schedule(
  'velo_ad_impressions_cleanup',
  '29 3 * * *',
  $$ delete from public.ad_impressions where shown_at < now() - interval '180 days' $$
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. ad_dismissals — expire after their cooldown × 2 (so same ad can recur)
-- ─────────────────────────────────────────────────────────────────────────────
select cron.schedule(
  'velo_ad_dismissals_cleanup',
  '35 3 * * *',
  $$ delete from public.ad_dismissals where dismissed_at < now() - interval '180 days' $$
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. bank_transactions — 12-month sliding window per PIPEDA minimisation
-- ─────────────────────────────────────────────────────────────────────────────
select cron.schedule(
  'velo_bank_transactions_cleanup',
  '41 3 * * *',
  $$ delete from public.bank_transactions where posted_at < now() - interval '12 months' $$
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Account-deletion grace period sweep — hard-deletes profiles flagged for
--    deletion >= 30 days ago. (Soft-delete flag added in next migration.)
-- ─────────────────────────────────────────────────────────────────────────────
-- Scheduled in 20260101000006 once the column exists.

-- ─────────────────────────────────────────────────────────────────────────────
-- Reload PostgREST schema after this migration
-- ─────────────────────────────────────────────────────────────────────────────
notify pgrst, 'reload schema';
