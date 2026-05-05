-- VELO initial schema
-- Region: ca-central-1 (PIPEDA mandatory)
-- All tables have RLS enabled with auth.uid() policies

create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. profiles
-- ─────────────────────────────────────────────────────────────────────────────
create table public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  phone               text unique,
  full_name           text,
  province            text,
  postal_code         text,
  street_address      text,
  city                text,
  date_of_birth       date,
  goals               text[] default '{}',
  onboarding_complete boolean not null default false,
  kyc_complete        boolean not null default false,
  expo_push_token     text,
  pipeda_consent_at   timestamptz,
  referral_code       text unique,
  referred_by         uuid references public.profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. flinks_connections
-- ─────────────────────────────────────────────────────────────────────────────
create table public.flinks_connections (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  institution     text not null,
  login_id_enc    bytea not null,            -- AES-256-GCM encrypted Flinks loginId
  request_id      text,
  status          text not null default 'active',  -- active|disconnected|error
  last_refresh_at timestamptz,
  error_code      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.flinks_connections (user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. credit_cards
-- ─────────────────────────────────────────────────────────────────────────────
create table public.credit_cards (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  flinks_connection_id uuid references public.flinks_connections(id) on delete set null,
  bank_brand          text not null,
  card_name           text not null,
  last4               text not null,
  network             text,                   -- visa|mastercard|amex
  balance             numeric(12,2) not null default 0,
  credit_limit        numeric(12,2),
  available           numeric(12,2),
  utilization_pct     numeric(5,2),
  apr                 numeric(5,2) not null default 20.99,
  min_payment         numeric(12,2) not null default 0,
  min_payment_source  text not null default 'calculated', -- parsed|calculated|user_confirmed
  due_date            date,
  status              text not null default 'active',
  last_fetched_at     timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index on public.credit_cards (user_id);
create index on public.credit_cards (due_date);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. bank_accounts (chequing/savings)
-- ─────────────────────────────────────────────────────────────────────────────
create table public.bank_accounts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  flinks_connection_id uuid references public.flinks_connections(id) on delete cascade,
  bank_brand      text not null,
  account_name    text not null,
  account_type    text not null,             -- chequing|savings
  last4           text not null,
  balance         numeric(12,2) not null default 0,
  available       numeric(12,2),
  is_primary      boolean not null default false,
  status          text not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.bank_accounts (user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. loyalty_accounts
-- ─────────────────────────────────────────────────────────────────────────────
create table public.loyalty_accounts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  program         text not null,             -- aeroplan|pc_optimum|scene_plus|...
  points_balance  integer not null default 0,
  cad_value       numeric(12,2) not null default 0,
  expiry_date     date,
  last_activity_at timestamptz,
  data_source     text not null default 'flinks_inferred', -- manual|flinks_inferred|api
  status          text not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.loyalty_accounts (user_id);
create index on public.loyalty_accounts (expiry_date);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. payment_transactions
-- ─────────────────────────────────────────────────────────────────────────────
create table public.payment_transactions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  total_amount    numeric(12,2) not null,
  fee             numeric(12,2) not null default 0,
  allocation_json jsonb not null,            -- [{card_id, amount, is_minimum, reason}]
  smart_split_used boolean not null default false,
  status          text not null default 'pending_confirm', -- pending_confirm|processing|sent|failed|cancelled
  vopay_ref       text,
  score_impact    text,
  failure_reason  text,
  confirmed_at    timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.payment_transactions (user_id, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. velocoins_ledger (immutable — no UPDATE/DELETE)
-- ─────────────────────────────────────────────────────────────────────────────
create table public.velocoins_ledger (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  amount      integer not null,              -- positive=earn, negative=redeem
  reason      text not null,                 -- bank_connect|bill_on_time|smart_split_used|expiry_prevented|referral|pro_purchase|redeem
  reference_id uuid,
  metadata    jsonb,
  created_at  timestamptz not null default now()
);
create index on public.velocoins_ledger (user_id, created_at desc);

-- enforce immutability
create or replace function public.velocoins_ledger_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'velocoins_ledger is append-only';
end $$;

create trigger velocoins_ledger_no_update
  before update on public.velocoins_ledger
  for each row execute function public.velocoins_ledger_immutable();

create trigger velocoins_ledger_no_delete
  before delete on public.velocoins_ledger
  for each row execute function public.velocoins_ledger_immutable();

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. subscriptions
-- ─────────────────────────────────────────────────────────────────────────────
create table public.subscriptions (
  user_id           uuid primary key references public.profiles(id) on delete cascade,
  status            text not null default 'free', -- free|trial|active|grace_period|expired|cancelled
  plan              text,                         -- monthly|annual
  is_pro            boolean not null default false,
  trial_ends_at     timestamptz,
  current_period_end timestamptz,
  cancelled_at      timestamptz,
  revenuecat_user_id text,
  product_id        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. ai_insights
-- ─────────────────────────────────────────────────────────────────────────────
create table public.ai_insights (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null,                  -- savings|points|score|spending|tfsa
  headline    text not null,
  body        text,
  cta_label   text,
  cta_route   text,
  cad_value   numeric(12,2),
  is_dismissed boolean not null default false,
  generated_at timestamptz not null default now(),
  expires_at  timestamptz
);
create index on public.ai_insights (user_id, generated_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. notifications
-- ─────────────────────────────────────────────────────────────────────────────
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null,                  -- payment_due|payment_sent|expiry_warning|score_change|system
  title       text not null,
  body        text,
  data        jsonb,
  is_read     boolean not null default false,
  delivered_at timestamptz,
  created_at  timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 11. audit_log
-- ─────────────────────────────────────────────────────────────────────────────
create table public.audit_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete set null,
  actor       text not null,                  -- user|system|edge_function
  action      text not null,
  target_type text,
  target_id   uuid,
  metadata    jsonb,
  ip_addr     inet,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index on public.audit_log (user_id, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at triggers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  for t in select unnest(array[
    'profiles','flinks_connections','credit_cards','bank_accounts',
    'loyalty_accounts','payment_transactions','subscriptions'
  ]) loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS — enable on every table, auth.uid() policies
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles            enable row level security;
alter table public.flinks_connections  enable row level security;
alter table public.credit_cards        enable row level security;
alter table public.bank_accounts       enable row level security;
alter table public.loyalty_accounts    enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.velocoins_ledger    enable row level security;
alter table public.subscriptions       enable row level security;
alter table public.ai_insights         enable row level security;
alter table public.notifications       enable row level security;
alter table public.audit_log           enable row level security;

-- profiles: user can read/update their own row
create policy "profiles_self_select" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_self_insert" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles_self_update" on public.profiles
  for update using (auth.uid() = id);

-- generic owner-row policy template applied to all user-scoped tables
do $$
declare t text;
begin
  for t in select unnest(array[
    'flinks_connections','credit_cards','bank_accounts','loyalty_accounts',
    'payment_transactions','subscriptions','ai_insights','notifications'
  ]) loop
    execute format($p$create policy "%1$s_owner_select" on public.%1$I for select using (auth.uid() = user_id)$p$, t);
    execute format($p$create policy "%1$s_owner_insert" on public.%1$I for insert with check (auth.uid() = user_id)$p$, t);
    execute format($p$create policy "%1$s_owner_update" on public.%1$I for update using (auth.uid() = user_id)$p$, t);
    execute format($p$create policy "%1$s_owner_delete" on public.%1$I for delete using (auth.uid() = user_id)$p$, t);
  end loop;
end $$;

-- velocoins_ledger: read-only for owner; only service role / edge functions can insert
create policy "velocoins_owner_select" on public.velocoins_ledger
  for select using (auth.uid() = user_id);

-- audit_log: read-only for owner
create policy "audit_owner_select" on public.audit_log
  for select using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- get_home_dashboard RPC
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.get_home_dashboard(p_user_id uuid)
returns jsonb language plpgsql security definer as $$
declare
  result jsonb;
begin
  if auth.uid() <> p_user_id then
    raise exception 'unauthorized';
  end if;

  select jsonb_build_object(
    'profile', (select to_jsonb(p) from public.profiles p where p.id = p_user_id),
    'credit_cards', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.due_date asc nulls last)
      from public.credit_cards c
      where c.user_id = p_user_id and c.status = 'active'
    ), '[]'::jsonb),
    'bank_accounts', coalesce((
      select jsonb_agg(to_jsonb(b))
      from public.bank_accounts b
      where b.user_id = p_user_id and b.status = 'active'
    ), '[]'::jsonb),
    'loyalty_accounts', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.expiry_date asc nulls last)
      from public.loyalty_accounts l
      where l.user_id = p_user_id and l.status = 'active'
    ), '[]'::jsonb),
    'ai_insights', coalesce((
      select jsonb_agg(to_jsonb(i) order by i.generated_at desc)
      from public.ai_insights i
      where i.user_id = p_user_id and not i.is_dismissed
        and (i.expires_at is null or i.expires_at > now())
      limit 5
    ), '[]'::jsonb),
    'velocoins_balance', coalesce((
      select sum(amount) from public.velocoins_ledger where user_id = p_user_id
    ), 0),
    'subscription', (select to_jsonb(s) from public.subscriptions s where s.user_id = p_user_id)
  ) into result;

  return result;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Service-role grants (bypasses RLS for edge functions).
-- Required after `drop schema public cascade` since that revokes default grants.
-- ─────────────────────────────────────────────────────────────────────────────
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- Authenticated users still need read access to RLS-protected tables.
grant usage on schema public to authenticated, anon;
grant select on all tables in schema public to authenticated;
alter default privileges in schema public grant select on tables to authenticated;
