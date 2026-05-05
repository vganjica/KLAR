-- VELO — Financial ads (Recommended For You)
-- Sprint 3 / Phase 1 — deterministic rules engine + impression/event tracking.
-- See ROADMAP.md §3 for full design rationale.

-- ─────────────────────────────────────────────────────────────────────────────
-- credit_scores — small companion table; recommend-ad references it for
-- Category 6 (credit-building) rule and the dashboard credit-health card.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.credit_scores (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  score       int  not null check (score between 300 and 900),
  bureau      text not null default 'equifax',  -- equifax | transunion
  fetched_at  timestamptz not null default now()
);
create index on public.credit_scores (user_id, fetched_at desc);

alter table public.credit_scores enable row level security;
create policy "credit_scores_owner_select" on public.credit_scores
  for select using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- financial_ads — partner inventory. Trigger conditions stored as JSONLogic
-- ASTs in trigger_logic. Edge function evaluates against gathered user signals.
-- ─────────────────────────────────────────────────────────────────────────────
create table public.financial_ads (
  id                       uuid primary key default gen_random_uuid(),
  partner_name             text not null,
  category                 text not null check (category in (
    'credit_card','balance_transfer','investment',
    'mortgage','insurance','credit_building'
  )),
  headline                 text not null,
  subheadline              text not null,
  offer_detail             text,
  cta_text                 text not null default 'Learn more',
  cta_url                  text not null,
  partner_logo_color       text,                       -- hex; same convention as banks
  partner_logo_initial     text,                       -- 1–2 chars
  referral_fee_cad         numeric(8,2),

  trigger_logic            jsonb not null,             -- JSONLogic AST
  status                   text not null default 'draft'
                                                       check (status in ('draft','approved','active','paused')),
  priority_score           int not null default 50,
  ecpm_cad                 numeric(10,2) not null default 0,  -- $ per 1k impressions
  attribution_days         int not null default 30,
  monthly_impression_cap   int,                        -- null = uncapped
  dismiss_cooldown_d       int not null default 30,
  sticky_window_h          int not null default 24,
  novelty_until            timestamptz,                -- cold-start boost expiry

  is_active                boolean not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index on public.financial_ads (status, is_active);
create index on public.financial_ads (category);

create trigger set_updated_at_financial_ads
  before update on public.financial_ads
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- ad_impressions — every ad shown. Sticky-window logic looks back here.
-- trigger_reason is audited, NEVER returned to client.
-- ─────────────────────────────────────────────────────────────────────────────
create table public.ad_impressions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  ad_id           uuid not null references public.financial_ads(id) on delete cascade,
  shown_at        timestamptz not null default now(),
  request_id      text,
  trigger_reason  text                                 -- audited only; not in API response
);
create index on public.ad_impressions (user_id, shown_at desc);
create index on public.ad_impressions (ad_id, shown_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- ad_events — click / dismiss / convert. Conversions arrive via partner S2S
-- postback (separate edge fn) and use idempotency keys to prevent dupes.
-- ─────────────────────────────────────────────────────────────────────────────
create table public.ad_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  ad_id       uuid not null references public.financial_ads(id) on delete cascade,
  kind        text not null check (kind in ('click','dismiss','convert')),
  occurred_at timestamptz not null default now(),
  metadata    jsonb
);
create index on public.ad_events (user_id, ad_id, kind, occurred_at desc);
create index on public.ad_events (ad_id, kind, occurred_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- ad_dismissals — category-level cooldowns, the single biggest trust lever.
-- ─────────────────────────────────────────────────────────────────────────────
create table public.ad_dismissals (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  ad_id        uuid not null references public.financial_ads(id) on delete cascade,
  category     text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, ad_id)
);
create index on public.ad_dismissals (user_id, category, dismissed_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS — owners can read their own activity. Inventory readable to authed users
-- when active+approved. Writes go through edge functions only (service role).
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.financial_ads enable row level security;
alter table public.ad_impressions enable row level security;
alter table public.ad_events enable row level security;
alter table public.ad_dismissals enable row level security;

create policy "ads_active_select" on public.financial_ads
  for select to authenticated
  using (is_active = true and status = 'active');

create policy "imp_owner_select" on public.ad_impressions for select using (auth.uid() = user_id);
create policy "evt_owner_select" on public.ad_events      for select using (auth.uid() = user_id);
create policy "dis_owner_select" on public.ad_dismissals  for select using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Seed inventory — three v1 partners covering 3 of 6 categories.
-- ─────────────────────────────────────────────────────────────────────────────
insert into public.financial_ads (
  partner_name, category, headline, subheadline, offer_detail,
  cta_text, cta_url, partner_logo_color, partner_logo_initial,
  referral_fee_cad, trigger_logic, status, priority_score, ecpm_cad
) values
-- Category 3 — TFSA / investment
(
  'Wealthsimple', 'investment',
  'Your $8,400 TFSA room is sitting unused',
  '4.5% tax-free interest. Open in 2 minutes.',
  null,
  'Open TFSA account', 'https://wealthsimple.com/r/velo',
  '#000000', 'WS',
  150.00,
  -- if (tfsa_room_cad > 5000 AND has_investment_account == false)
  '{"and":[{">":[{"var":"tfsa_room_cad"},5000]},{"==":[{"var":"has_investment_account"},false]}]}'::jsonb,
  'active', 80, 18.50
),
-- Category 2 — Balance transfer
(
  'MBNA', 'balance_transfer',
  'Cut 22.99% APR to 0% for 12 months',
  'Transfer your balance to MBNA. No annual fee.',
  null,
  'Apply now', 'https://mbna.ca/r/velo',
  '#C8102E', 'MB',
  120.00,
  -- if (max_card_apr > 19.99 AND max_card_balance > 500)
  '{"and":[{">":[{"var":"max_card_apr"},19.99]},{">":[{"var":"max_card_balance"},500]}]}'::jsonb,
  'active', 75, 14.20
),
-- Category 6 — Credit building
(
  'Neo Financial', 'credit_building',
  'Build your score with a secured card',
  'No credit check. Reports to Equifax & TransUnion.',
  null,
  'Get started', 'https://neofinancial.com/r/velo',
  '#7C3AED', 'NE',
  60.00,
  -- if (credit_score < 650)
  '{"<":[{"var":"credit_score"},650]}'::jsonb,
  'active', 70, 8.90
);
