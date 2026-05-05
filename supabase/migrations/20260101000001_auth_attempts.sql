-- VELO — auth abuse-prevention surface
-- Tracks OTP send + verify attempts for sliding-window rate limits and lockouts.
-- Written exclusively by edge functions (service role). RLS denies all client access.

create table public.auth_attempts (
  id          uuid primary key default gen_random_uuid(),
  phone_hash  text not null,                     -- sha256(phone) — never store raw phone here
  ip_hash     text,                              -- sha256(ip) for IP-based limits
  kind        text not null,                     -- otp_send | otp_verify_ok | otp_verify_fail
  request_id  text,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index on public.auth_attempts (phone_hash, created_at desc);
create index on public.auth_attempts (ip_hash, created_at desc);
create index on public.auth_attempts (kind, created_at desc);

alter table public.auth_attempts enable row level security;
-- No policies = no client access. Service role bypasses RLS.

-- Lockout view: phones with 5+ failed verifies in the last 15 minutes
create or replace view public.auth_lockouts as
select phone_hash, count(*) as fail_count, max(created_at) as last_fail
from public.auth_attempts
where kind = 'otp_verify_fail'
  and created_at > now() - interval '15 minutes'
group by phone_hash
having count(*) >= 5;

-- Idempotency keys for mutating endpoints (payments, redemptions).
-- TTL 24h, enforced by a periodic cleanup or a partial index + cron.
create table public.idempotency_keys (
  key         text primary key,
  user_id     uuid references public.profiles(id) on delete cascade,
  endpoint    text not null,
  request_hash text not null,                    -- sha256 of canonicalised request body
  response    jsonb,
  status_code int,
  created_at  timestamptz not null default now()
);
create index on public.idempotency_keys (user_id, created_at desc);
create index on public.idempotency_keys (created_at);  -- for TTL sweeps

alter table public.idempotency_keys enable row level security;
-- No client policies. Edge functions only.
