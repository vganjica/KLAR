-- VELO — Store + redemptions (Sprint 4.3)
-- Closes the loop: VeloCoins earn (already shipped) → store inventory → redeem.
-- Inventory + ledger debit + audit, idempotency-protected.

-- ─────────────────────────────────────────────────────────────────────────────
-- store_items — redeemable inventory
-- ─────────────────────────────────────────────────────────────────────────────
create table public.store_items (
  id              uuid primary key default gen_random_uuid(),
  sku             text unique not null,
  category        text not null check (category in (
    'pro_feature','bill_credit','gift_card','partner_offer','featured'
  )),
  title           text not null,
  subtitle        text,
  description     text,
  cost_vc         integer not null check (cost_vc > 0),
  cad_value       numeric(8,2),                          -- $ shown alongside VC, when applicable
  tag             text,                                  -- POPULAR | BEST VALUE | LIMITED
  icon            text not null default '★',
  accent_color    text,                                  -- hex
  status          text not null default 'active' check (status in ('draft','active','paused','sold_out')),
  inventory_total int,                                   -- null = unlimited
  one_per_user    boolean not null default false,
  effective_days  int,                                   -- e.g. 30 = grants Pro for 30 days
  metadata        jsonb,                                 -- { feature_flag, code_template, ... }
  sort_order      int not null default 100,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.store_items (status, sort_order);

create trigger set_updated_at_store_items
  before update on public.store_items
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- redemptions — fulfilled purchases
-- ─────────────────────────────────────────────────────────────────────────────
create table public.redemptions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  item_id         uuid not null references public.store_items(id),
  cost_vc         integer not null,
  status          text not null default 'fulfilled'
                              check (status in ('pending','fulfilled','failed','refunded')),
  fulfillment     jsonb,                                 -- { code, expiry_at, applied_to_card_id, ... }
  ledger_entry_id uuid,                                  -- the velocoins_ledger row that debited
  idempotency_key text unique,
  created_at      timestamptz not null default now()
);
create index on public.redemptions (user_id, created_at desc);
create index on public.redemptions (item_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS — items readable to authenticated; redemptions owner-scoped read.
-- All writes go through redeem-velocoins edge function (service role).
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.store_items enable row level security;
alter table public.redemptions enable row level security;

create policy "store_items_active_select" on public.store_items
  for select to authenticated using (status = 'active');

create policy "redemptions_owner_select" on public.redemptions
  for select using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Helper: current VeloCoins balance for a user (sum of immutable ledger).
-- Wraps the existing append-only ledger in a SECURITY DEFINER fn so the edge
-- function (and this fn's callers) get a single source of truth.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.velocoins_balance(p_user_id uuid)
returns integer language plpgsql security definer as $$
declare
  bal integer;
begin
  select coalesce(sum(amount), 0) into bal
    from public.velocoins_ledger
    where user_id = p_user_id;
  return bal;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Seed inventory — matches the v1 store screen.
-- ─────────────────────────────────────────────────────────────────────────────
insert into public.store_items (sku, category, title, subtitle, description,
  cost_vc, cad_value, tag, icon, accent_color, effective_days, sort_order)
values
  ('feat_smartsplit_30d', 'featured',     '1 Month Smart Split', 'FULL ACCESS · NO SUBSCRIPTION',
   'Unlock Smart Split for 30 days — pay smarter across all your cards.',
   500, null,  'LIMITED',    '⚡', '#C9AB72', 30, 1),

  ('pro_expiry_guard',    'pro_feature',  'Expiry Guard',         'AUTO-PROTECT',
   'Auto-redeem points before they expire. Worth ~$200 / yr.',
   200, null,  null,         '🛡', '#637DFF', null, 10),

  ('pro_ai_advisor',      'pro_feature',  'AI Advisor',           'UNLIMITED',
   'Unlimited AI insights tailored to your accounts.',
   350, null,  null,         '🤖', '#C9AB72', null, 11),

  ('pro_family_sharing',  'pro_feature',  'Family Sharing',       'UP TO 5',
   'Share VELO Pro across 5 family members.',
   500, null,  null,         '👨‍👩‍👧', '#9B59B6', null, 12),

  ('pro_themes',          'pro_feature',  'Custom Themes',        '12 THEMES',
   'Personalise the look of your VELO terminal.',
   150, null,  null,         '🎨', '#22C55E', null, 13),

  ('credit_5',            'bill_credit',  '$5 Statement Credit',  'ANY CARD',
   '$5 credit applied to any connected card on next statement.',
   250, 5.00,  'POPULAR',    '🪙', '#22C55E', null, 20),

  ('credit_15',           'bill_credit',  '$15 Statement Credit', 'ANY CARD',
   '$15 credit applied to any connected card on next statement.',
   650, 15.00, null,         '🪙', '#22C55E', null, 21),

  ('credit_30',           'bill_credit',  '$30 Statement Credit', 'ANY CARD',
   '$30 credit applied to any connected card on next statement.',
   1200, 30.00,'BEST VALUE', '🪙', '#22C55E', null, 22);
