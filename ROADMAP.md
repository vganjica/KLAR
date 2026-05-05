# KLAR — Roadmap & Decision Log

> Living document. Last updated: **2026-04-28**.
> Companions: [ARCHITECTURE.md](ARCHITECTURE.md) (backend posture), [CHECKPOINT.md](CHECKPOINT.md) (Phase 1 scaffolding inventory).

---

## 0. North Star

> A premium Canadian fintech that helps users own every dollar they've earned — built to a security and compliance standard that survives a Big Six bank's risk review.

Every roadmap item below is judged against three rules:

1. **Trust > revenue** — never ship a feature that erodes user trust for short-term yield.
2. **Architecture before features** — invest in BFF + RLS + idempotency + audit *before* the next visible feature.
3. **Honest framing** — no false claims (e.g. "AI detected your banks"), no dark patterns, no buried fees.

---

## 1. Done this session — 2026-04-28

### 1.1 Auth backend (production-grade, Deno + Supabase)

Replaced direct `supabase.auth.signInWithOtp` calls from the client with a BFF-pattern edge-function layer.

| File | Purpose |
|---|---|
| [supabase/functions/auth-otp-send/index.ts](supabase/functions/auth-otp-send/index.ts) | Rate-limited OTP send |
| [supabase/functions/auth-otp-verify/index.ts](supabase/functions/auth-otp-verify/index.ts) | Verify + lockout + profile upsert |
| [supabase/functions/_shared/cors.ts](supabase/functions/_shared/cors.ts) | Locked-down CORS allowlist |
| [supabase/functions/_shared/errors.ts](supabase/functions/_shared/errors.ts) | Typed error taxonomy |
| [supabase/functions/_shared/rate-limit.ts](supabase/functions/_shared/rate-limit.ts) | Sliding-window rate limits + lockout |
| [supabase/functions/_shared/audit.ts](supabase/functions/_shared/audit.ts) | Audit log writer + structured logs |
| [supabase/migrations/20260101000001_auth_attempts.sql](supabase/migrations/20260101000001_auth_attempts.sql) | `auth_attempts`, `idempotency_keys`, `auth_lockouts` view |

**Hardening over the previous client-direct approach:**
- Sliding-window rate limits: 1/min/phone, 3/hr/phone, 10/hr/IP for OTP send.
- 5-fail-in-15-min lockout per phone (read from `auth_lockouts` view).
- Phone hashed (SHA-256) before storage in `auth_attempts` — never store raw phones in abuse logs.
- Generic responses prevent phone enumeration.
- `X-Request-Id` correlation end-to-end (client → edge fn → log → audit row).

### 1.2 Hardened API client

[lib/api-client.ts](lib/api-client.ts) — single fetch wrapper for every BFF call. Features: timeout, jittered exponential backoff retry (idempotent calls only), Idempotency-Key generation, typed `ApiError`, `userMessage()` for UI mapping. Never throws raw network errors at screens.

### 1.3 Schema reconciliation

[lib/supabase.ts](lib/supabase.ts) and [lib/api.ts](lib/api.ts) rewritten to match the actual `profiles` / `flinks_connections` / `velocoins_ledger` schema. Old `users` / `plaid_items` / `rewards` types deleted. `fetchHomeDashboard` now calls the atomic `get_home_dashboard` RPC instead of N parallel REST calls.

### 1.4 UI / UX work

| Screen | Change |
|---|---|
| [app/(auth)/phone.tsx](app/(auth)/phone.tsx) | Errors via `userMessage(err)` |
| [app/(auth)/otp.tsx](app/(auth)/otp.tsx) | Errors via `userMessage(err)` |
| [app/(auth)/name.tsx](app/(auth)/name.tsx) | Now routes to `/(auth)/kyc` instead of skipping it |
| [app/(auth)/kyc.tsx](app/(auth)/kyc.tsx) | **Full redesign**: progress dots, personalised hero, trust pills, 3 stepped section cards (Legal name / DOB / Address), floating-label inputs, age validation from DOB, postal code regex, 13-province grid, FINTRAC disclosure card, sticky CTA |
| [app/(auth)/bank-detection.tsx](app/(auth)/bank-detection.tsx) | **Reframed** — dropped illegal "AI detected your banks" claim. Now "Connect your accounts, [name]". Big Six 3×2 tile grid + branded logos + "I bank somewhere else" CTA |
| [app/(auth)/add-bank.tsx](app/(auth)/add-bank.tsx) | Real working search filter (was no-op), branded logos, A→Z grouping derived from `constants/banks.ts`, empty state, gold counter pill |
| [app/(auth)/goals.tsx](app/(auth)/goals.tsx) | "Alex" hardcoded → generic "you" (this screen runs *before* name) |
| [app/(tabs)/index.tsx](app/(tabs)/index.tsx) | Header: `KLAR` → personalised `Good morning, [first name]` + initials avatar. Credit-score card redesigned with **Equifax provider chip** + 300→900 range bar + auto-band (Excellent/Very Good/Good/Fair/Poor) + soft-check disclosure |
| [app/(tabs)/profile.tsx](app/(tabs)/profile.tsx) | Reads `authStore.profile.full_name` with onboarding fallback |
| [components/ui/BankLogo.tsx](components/ui/BankLogo.tsx) | New shared component — branded color tile + initials. Single source of truth for bank logos across the app. Legally safer than 3rd-party PNGs for v1 |
| [app/local.tsx](app/local.tsx) | New **KLAR LOCAL** screen — 2× KLAR Coins at Canadian local partners. Search, city picker, category chips, featured card, list rows with distance + reward chips, "How it works" |
| [app/(tabs)/points.tsx](app/(tabs)/points.tsx) | Discovery tile linking to `/local` |

### 1.5 Strategic decisions

**Stack: Deno + Supabase Edge stays.** Discussed Node migration; concluded BFF pattern matters more than language. Lift-and-shift to Node/Fastify on Fly.io is a 1–2 week migration if we need it later (>1k req/s sustained).

**Banking app detection: dropped permanently.** iOS App Store rejects (Guideline 5.1.2/2.5.13), Android Play Store restricts `QUERY_ALL_PACKAGES` for finance apps, PIPEDA + Quebec Law 25 layer compliance liability. Replaced with smart-default Big Six selection — what every Canadian fintech actually does.

**Bank logos: branded color tiles, not real PNGs.** Same posture as KOHO/Plaid Link v1. We swap to real assets via Flinks's partner asset feed once we're a licensed integration partner.

---

## 2. Sprint 2 — Auth + KYC backend wiring

> Everything below depends on Supabase project being provisioned in `ca-central-1` and migrations applied. Out-of-scope until that's done.

| # | Task | Files | Notes |
|---|---|---|---|
| 2.1 | Apply both migrations to live Supabase | `supabase/migrations/*` | `supabase db push` after `link --project-ref` |
| 2.2 | Configure Twilio in Supabase Auth → Phone provider | n/a | already done per earlier session |
| 2.3 | Set `VELO_ALLOWED_ORIGINS` for prod CORS lockdown | edge-fn secret | needed only for web build |
| 2.4 | New edge function `auth-kyc-submit` | new | persists profile + flips `kyc_complete=true` + audit. Replaces the `router.back()` stub in [kyc.tsx](app/(auth)/kyc.tsx) |
| 2.5 | Wire `getHomeDashboard()` to real RPC, drop MOCK | [app/(tabs)/index.tsx](app/(tabs)/index.tsx) | guard with `USE_MOCK` flag in [constants/dev.ts](constants/dev.ts) |
| 2.6 | Sentry init with `tracesSampleRate: 0.2` | [app/_layout.tsx](app/_layout.tsx) | DSN via `EXPO_PUBLIC_SENTRY_DSN` |
| 2.7 | Idempotency cleanup cron (daily) | Postgres pg_cron | `delete from idempotency_keys where created_at < now() - interval '24 hours'` |

---

## 3. Sprint 3 — Financial Ads (Recommended For You)

> Detailed PRD discussed 2026-04-28. Strategic plan: 3 layers, ship Layer 1 only this sprint, scaffold Layer 2 hooks in the schema.

### 3.1 Architecture

```
┌─────────────────────────────────────────┐
│ 1. Eligibility rules (deterministic)     │  ← Sprint 3
│    JSONLogic AST in trigger_logic        │
└─────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────┐
│ 2. Scoring function                      │  ← Sprint 3
│    score = priority × eCPM ×             │
│            confidence × pacing_mult ×    │
│            (1 - recency_penalty)         │
└─────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────┐
│ 3. Bandit / ML ranker                    │  ← Phase 2 (post-100k impressions)
│    Thompson sampling on top of (1)+(2)   │
└─────────────────────────────────────────┘
```

### 3.2 Why rules, not ML, for v1

- **Cold start** — no labeled data; ML on zero impressions is a coin flip.
- **FCAC + FINTRAC explainability** — must be able to explain *why* an ad was shown if challenged. Rules: trivial. ML black-box: bad day in court.
- **Quebec Law 25** — automated decision-making with significant effects requires disclosure. Rules don't trigger this; opaque ML does.
- **Competition Bureau Jun-2024 AI guidance** — calling rules "AI" in marketing is a misleading-claim risk. Don't write "AI selection" in copy until the model is real.
- **Iteration speed** — rule bug = 5min fix. Model bug = retraining cycle.

### 3.3 Six categories worth pursuing

| # | Category | Trigger signal | Avg referral fee CAD |
|---|---|---|---|
| 1 | Credit card upgrade | User has zero-rewards card | $50–150 |
| 2 | Balance transfer | APR > 19.99% AND balance > $500 | $75–150 |
| 3 | TFSA / investment | TFSA room > $5,000 AND no investment account | $100–150 |
| 4 | Mortgage | Age 28–40 + rental txns + no mortgage txns | $200–400 |
| 5 | Insurance | High-income pattern + no insurance txns | $30–100 |
| 6 | Credit building | Credit score < 650 | $25–75 |

### 3.4 v1 priority function (deterministic)

```
if credit_score < 650:                            → Category 6
elif tfsa_room > 5000 and no_invest_acct:         → Category 3
elif any_apr > 19.99 and any_balance > 500:       → Category 2
elif mortgage_age and no_mortgage_txns:           → Category 4
elif any_card_earns_zero_rewards:                 → Category 1
elif no_insurance_detected:                       → Category 5
else:                                              → no ad shown (preserves trust)
```

### 3.5 v1 schema — augmented from initial PRD

> The PRD's schema was 90% there. These additions are **cheap to bake in now, expensive to retrofit**:

```sql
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
  partner_logo_url         text,
  referral_fee_cad         numeric(8,2),

  trigger_logic            jsonb not null,           -- JSONLogic AST (not freeform)
  status                   text not null default 'draft',
                                                    -- draft | approved | active | paused
  priority_score           int not null default 50,
  ecpm_cad                 numeric(8,2) default 0,   -- effective revenue / 1000 impressions
  attribution_days         int not null default 30,  -- per-partner conversion window
  monthly_impression_cap   int,                      -- pacing target, NULL = uncapped
  dismiss_cooldown_d       int not null default 30,
  sticky_window_h          int not null default 24,  -- same ad to same user for N hours
  novelty_until            timestamptz,              -- cold-start priority boost

  is_active                boolean not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table public.ad_impressions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  ad_id       uuid not null references public.financial_ads(id),
  shown_at    timestamptz not null default now(),
  request_id  text,
  trigger_reason text                                -- audited; never returned to client
);
create index on public.ad_impressions (user_id, shown_at desc);
create index on public.ad_impressions (ad_id, shown_at desc);

create table public.ad_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  ad_id       uuid not null references public.financial_ads(id),
  kind        text not null check (kind in ('click','dismiss','convert')),
  occurred_at timestamptz not null default now(),
  metadata    jsonb
);
create index on public.ad_events (user_id, ad_id, kind);

create table public.ad_dismissals (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  ad_id       uuid not null references public.financial_ads(id),
  category    text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, ad_id)
);

alter table public.financial_ads enable row level security;
alter table public.ad_impressions enable row level security;
alter table public.ad_events enable row level security;
alter table public.ad_dismissals enable row level security;

-- Read policy: only active+approved ads visible to authenticated users
create policy "ads_active_select" on public.financial_ads
  for select to authenticated
  using (is_active = true and status = 'active');

-- Users can read their own impression/event/dismissal history
create policy "imp_owner_select" on public.ad_impressions for select using (auth.uid() = user_id);
create policy "evt_owner_select" on public.ad_events for select using (auth.uid() = user_id);
create policy "dis_owner_select" on public.ad_dismissals for select using (auth.uid() = user_id);

-- Writes go through edge functions only (service role bypasses RLS).
```

### 3.6 Edge functions to build

| Function | Purpose |
|---|---|
| `recommend-ad` | Pulls user signals, evaluates JSONLogic eligibility, scores, returns top-1 (or null). **Never returns trigger reason to client.** |
| `track-ad-event` | Records impression / click / dismiss / convert. Idempotency-Key required for `convert`. |
| `partner-conversion-webhook` | Receives S2S postbacks from partners (Wealthsimple, MBNA). Validates signature. Inserts `convert` event with attribution lookup against `ad_impressions` within `attribution_days`. |

### 3.7 Operational discipline (gate before partner #1)

- **Internal admin dashboard** showing impressions / CTR / conversion / pacing per ad. **No partner signs without this.** They ask in week 2.
- **Creative QA flow** — every new ad starts at `status='draft'`, goes through approval audit, then `'approved'` → `'active'`.
- **Click-fraud guards** — same user can't generate >3 clicks/ad/24h; counted clicks must be from authenticated users with established session.

### 3.8 UI work

- Redesign the current dashboard "Recommended for you" card per the user's attached image (icon block, partner name + tag, headline, sub, CTA, FCAC referral disclosure footer).
- Make slot data-driven (`useRecommendedAd()` hook).
- Empty state: render *nothing* if no ad qualifies. Don't fill with generic.
- FCAC disclosure copy in tertiary text under the CTA: *"KLAR may earn a referral fee if you apply. This is not financial advice."*

### 3.9 Phases

| Phase | When | What |
|---|---|---|
| **1** | Sprint 3 | Rules engine + schema + dashboard slot + 2–3 seed ads (Wealthsimple TFSA, MBNA balance transfer, Neo secured) |
| **2** | After 100k impressions | Thompson-sampling bandit on top of eligibility — learns which creative converts per segment |
| **3** | After 1M impressions | Trained ML ranker with user embeddings, kept as a *ranker* on top of rules — never a black-box decision-maker |

---

## 4. Sprint 4 — Flinks integration (revised plan, 2026-04-29)

> Verified Flinks product surface: **Connect** (data), **Enrich** (categorisation), **Identity** (KYC pre-fill), **Pay** (A2A only — EFT + Interac RFM). Flinks Pay does **not** support credit card payments. For "Pay All Together" we still need **VoPay** (or equivalent) on the rails side. See in-product confirmation in `/products/pay`.

### Sprint 4A — Connect + Enrich (DONE in code, needs config)

| File | Status |
|---|---|
| [supabase/functions/_shared/flinks.ts](supabase/functions/_shared/flinks.ts) | ✅ Flinks REST wrapper |
| [supabase/functions/flinks-authorize/index.ts](supabase/functions/flinks-authorize/index.ts) | ✅ Returns iframe URL |
| [supabase/functions/flinks-ingest/index.ts](supabase/functions/flinks-ingest/index.ts) | ✅ Authorize → Accounts → DB. AES-256-GCM encrypts `login_id_enc` |
| [components/ui/FlinksConnect.tsx](components/ui/FlinksConnect.tsx) | ✅ WebView wrapper, postMessage relay |
| [app/(auth)/bank-detection.tsx](app/(auth)/bank-detection.tsx) | ✅ Continue → opens Flinks Connect |

### Required config to flip live (Sprint 4A)

```bash
npm install react-native-webview
npx expo install react-native-webview     # native config

npx supabase secrets set FLINKS_INSTANCE=toolbox            # sandbox
npx supabase secrets set FLINKS_CUSTOMER_ID=<from-Flinks>
npx supabase secrets set FLINKS_DEMO=true                   # sandbox only
npx supabase secrets set FLINKS_LOGIN_ID_KEY=$(openssl rand -hex 32)
npx supabase secrets set VELO_FLINKS_REDIRECT="velo://flinks/callback"

npx supabase functions deploy flinks-authorize --no-verify-jwt
npx supabase functions deploy flinks-ingest --no-verify-jwt
```

### Sprint 4B — Equifax score + smart triggers (~1 day)
Use existing `EQUIFAX_CLIENT_ID` / `EQUIFAX_SANDBOX` secrets. New `credit-score-fetch` edge fn → writes `credit_scores` row → recommend-ad's Category-6 rule fires.

### Sprint 4C — VoPay payment rails (~5 days)

**Architecture**:
```
User → Flinks Pay (PAD agreement on chequing)
     → VoPay (push EFT to credit card billers)
     → payment_transactions row + audit
```

New edge fns: `payment-init` (PAD setup), `payment-execute` (already scaffolded — needs VoPay calls), `payment-webhook` (VoPay status updates).

### Sprint 4D — Insights + Enrich
Pull 12mo categorised txns from Flinks Enrich → cache in a new `transactions_summary` table → power Insights tab + recommend-ad's mortgage/insurance/rent triggers.

### Sprint 4E — KYC pre-fill from Flinks Identity
On first Flinks Connect, the `flinks-ingest` already returns `profile_prefill: { first_name, last_name }`. Extend to address + DOB. KYC screen reads these as defaults so the user types nothing.

---

## 5. Sprint 5+ — Backlog (priority-ordered)

### 5.1 Smart Split + Pay
- Wire [`smart-split-calculate`](supabase/functions/smart-split-calculate/) edge fn to dashboard's "Pay All Together" flow
- [`payment-execute`](supabase/functions/payment-execute/) — VoPay integration; idempotency-key required
- Pay confirmation success screen with VeloCoin earn animation

### 5.2 Flinks nightly refresh
- [`flinks-nightly-refresh`](supabase/functions/flinks-nightly-refresh/) — pg_cron daily; re-authorise each `flinks_connections` row; refresh balances/min/due

### 5.3 KLAR Coins lifecycle
- [`redeem-velocoins`](supabase/functions/redeem-klarcoins/) (folder name still old) — gift cards, statement credits, Pro
- Earn rules: bank connect (+200), bill on time (+45), smart split used (+25), expiry prevented (+50)
- Append-only `velocoins_ledger` already enforces immutability via trigger

### 4.4 KLAR LOCAL backend
- New `partner_offers` table (will overlap with `financial_ads`? — decide: keep separate, different economics)
- Geocoded partner locations + distance calc
- 2× multiplier event posted to `velocoins_ledger` on partner card transaction (requires Flinks merchant-name matching)

### 4.5 RevenueCat / Pro subscription
- [`revenuecat-webhook`](supabase/functions/revenuecat-webhook/) — already scaffolded; wire to `subscriptions` table
- Paywall screen — currently `app/paywall.tsx` (not yet redesigned per V01 mockups)

### 4.6 AI insights
- [`ai-insights-generate`](supabase/functions/ai-insights-generate/) — cron-scheduled per user
- "KLAR INSIGHT" copy on dashboard reads from `ai_insights` table
- Use Anthropic Claude Sonnet for generation; cache per user × week

### 4.7 Notifications
- Expo push tokens stored on `profiles.expo_push_token`
- Triggers: payment due 2d before, payment sent, score change, expiry warning
- `notifications` table for in-app inbox

### 4.8 Settings + privacy
- Connected banks (disconnect flow)
- Loyalty programs (manual add)
- Data export (PIPEDA right of access)
- Delete account flow (PIPEDA right of erasure — must cascade to all `profiles.id` references)

### 4.9 Branded screens still needing redesign
> From [project_overview](C:\Users\yeshu\.claude\projects\c--Users-yeshu-PAYE-klar\memory\project_overview.md):
- `pay-review.tsx`, `pay-success.tsx`, `paywall.tsx`, `settings.tsx`
- Modals: `pay-card-select.tsx`, store sub-views

---

## 5. Architecture upgrades — when to do them

| Trigger | Upgrade |
|---|---|
| >100 req/s sustained | Move rate-limit storage from Postgres to Upstash Redis |
| >1k req/s sustained | Lift edge functions to Node/Fastify on Fly.io `yyz` |
| First partnership signed | Internal admin dashboard for impressions/conversions |
| 100k ad impressions | Phase 2 of recommendations (Thompson-sampling bandit) |
| 1M ad impressions | Phase 3 — ML ranker on top of rules |
| Hitting Supabase function timeout (60s) | Migrate long-running jobs to Cloud Run / pg_cron-only |
| First regulator inquiry | (We're already audit-logged; just produce SQL.) |

---

## 6. Compliance posture — running list

| Framework | Status | Note |
|---|---|---|
| PIPEDA | ✅ baseline | Region: ca-central-1; consent timestamp on every `profiles` row |
| FINTRAC | ⏳ KYC scaffolded | Submission flow in 2.4 |
| FCAC referral disclosure | ⏳ pending | Copy ready; ship in Sprint 3.8 |
| Quebec Law 25 | ⏳ pending | Required if ML ranking is added (Phase 3). Rules-based is safe. |
| Competition Bureau (AI claims) | ✅ aware | No "AI" copy until model is real |
| OSFI B-13 (third-party risk) | n/a until federally regulated | Track for partner relationships |
| Apple App Store 5.1.2 / 2.5.13 | ✅ safe | Banking-app detection dropped |
| Google Play sensitive permissions | ✅ safe | No `QUERY_ALL_PACKAGES` |

---

## 7. Glossary of session decisions

| Decision | Rationale |
|---|---|
| Stay on Deno + Supabase Edge | BFF architecture matters more than language; Node lift is 1–2w if needed |
| Drop "AI detected your banks" | Apple/Google rejection + CASL misleading-claim risk + zero Canadian fintech does it |
| Branded color logos for banks | Legal safety vs 3rd-party PNGs; swap to Flinks asset feed later |
| `BankLogo` shared component | Single source of truth across screens |
| Rules engine, not ML, for ad selection | Cold start + FCAC explainability + Law 25 + Competition Bureau |
| Server-side ad selection | Client-side leaks partner economics + financial profile |
| Don't-show-ad fallback | Empty Zone 9 preserves trust better than generic ads |
| 24h sticky ad per user | +30% conversion; user thinks about it across sessions |
| `ad_dismissals` cooldown by **category**, not just ad | Single biggest user-trust lever |
| JSONLogic for `trigger_logic` | Auditable spec; no custom DSL drift |
| Initials + greeting on dashboard, not "KLAR" | Personalisation > brand on a logged-in screen |
| KYC inserted into onboarding flow (`name → kyc → goals`) | Was previously orphaned — never reached |
| 4-step KYC progress with live validation | Reduces drop-off; reveals progress |
| 3-province + postal regex validation | Cuts FINTRAC rejection rate at source |

---

## 8. Open questions for next session

1. **Deploy target for prod web build** — `expo export` to Vercel? Or native-only for v1 to avoid web CORS surface entirely?
2. **Sentry vs Datadog** for observability — Sentry better for client; Datadog better for backend. Likely both.
3. **Partner pipeline** — Wealthsimple, MBNA, Neo are easy intros. Who owns BD?
4. **KLAR Coins ↔ partner economics** — when a user redeems 200 VC = $2 statement credit, who funds the $2? Us (CAC), partner, or interchange?
5. **KLAR LOCAL vs financial_ads schema** — keep separate (different economics — flat partner fee vs funded application referral)? Or unify under a `recommendations` polymorphic table? Lean toward separate.
