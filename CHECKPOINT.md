# KLAR — CHECKPOINT.md

> Canonical state of the mobile app. Last updated: **2026-04-30**. Mirror of `~/.claude/projects/.../memory/pending_work.md` for in-repo discoverability.

## Brand

- **Name:** KLAR (canonical — earlier placeholder names have been fully removed)
- **Domain:** klar.cards (owned)
- **Coins:** KLAR Coins
- **Wedge tagline:** *"Pay every credit card. In one tap."*
- **Wedge insight:** *"Canadians carry 2.7 credit cards and pay each one through a different bank app. KLAR replaces the guesswork with one smart tap."*
- **Tab bar:** 5 tabs — HOME / PAY / STORE / INSIGHTS / PROFILE (floating pill, gold-active)

See [BRAND.md positioning doc in landing repo](../klar-landing/BRAND.md).

## Status overview

| Layer | Status |
|---|---|
| Mobile app code | ~95% complete; runs end-to-end on mocks |
| Backend edge functions | All written + deployed; OTP works live |
| Supabase migrations | 7 applied, schema clean |
| Flinks integration | Code complete, **needs customer ID** |
| VoPay integration | Stubbed, **awaiting account** (sales contacted Apr 30) |
| Equifax integration | Sandbox returns deterministic mock; **needs prod tier** |
| EAS Build | Not configured |
| Apple/Google Dev accounts | Not enrolled |
| FINTRAC registration | Not started |
| Lawyer-reviewed Privacy + ToS | Drafts in place, **not reviewed** |
| Sentry / observability | Wrapper ready, **needs DSN + install** |
| Push notifications | Wrapper ready, **needs install** |

## Database

Supabase project: `grlidjvtvsxhcktzurdl.supabase.co` in `ca-central-1`.

Migrations applied (in order):
- `20260101000000_init.sql` — 11 core tables, RLS, `get_home_dashboard` RPC, service-role grants (survives `drop schema cascade`)
- `20260101000001_auth_attempts.sql` — auth_attempts, idempotency_keys, auth_lockouts view
- `20260101000002_financial_ads.sql` — financial_ads, ad_impressions, ad_events, ad_dismissals, credit_scores
- `20260101000003_store_redemptions.sql` — store_items, redemptions, velocoins_balance() RPC
- `20260101000004_pay_and_transactions.sql` — bank_transactions, payment_allocations, payment_transactions extensions
- `20260101000005_retention_crons.sql` — pg_cron daily cleanup (idempotency 24h, auth_attempts 90d, ad_impressions 180d, bank_transactions 12mo)
- `20260101000006_account_deletion.sql` — soft-delete column + 30-day hard-delete cron

## Edge functions deployed

All deployed with `--no-verify-jwt` (JWT verified inside each handler):
- `auth-otp-send`, `auth-otp-verify` — **live, working**
- `auth-kyc-submit`
- `recommend-ad`, `track-ad-event`
- `redeem-velocoins`
- `flinks-authorize`, `flinks-ingest`
- `credit-score-fetch`
- `payment-init`, `payment-execute`
- `account-data-export`, `account-delete`

Folders scaffolded but not yet implemented:
- `flinks-nightly-refresh`
- `ai-insights-generate`
- `revenuecat-webhook`
- `partner-conversion-webhook` (designed in ROADMAP §3.7, not yet written)

## App routes (current, after onboarding compression)

```
splash → phone → otp → name → kyc → bank-detection → banks-connected → DASHBOARD
```

Tabs: HOME · PAY · STORE · INSIGHTS · PROFILE.
Stack routes: `/coins` · `/local` · `/partner-voucher` · `/redemption-success` · `/pay-card-select` · `/pay-review` · `/pay-success` · `/notifications` · `/settings` · `/legal/privacy` · `/legal/terms`.

**Cut from earlier flow:** `connect-bank.tsx`, `connecting.tsx`, `magic-moment.tsx`, `goals.tsx`. Files removed.

## Critical pending work

See `ROADMAP.md` and `~/.claude/projects/.../memory/pending_work.md` for the full sprint sequencing.

**Hard blockers (founder action required):**
1. Apply for Flinks customer ID
2. Reply to VoPay sales (email drafted in chat history)
3. Email Plooto + Trolley sales in parallel
4. Enroll in Apple Developer + Google Play
5. CIPO Class 36 trademark search on KLAR (~$1.5K via fintech lawyer)
6. Lawyer review of Privacy + Terms drafts
7. FINTRAC registration

**Code work Claude can do without unblocks:**
1. Wire `bank_transactions` ingestion into `flinks-ingest` (Sprint 4D)
2. Build `flinks-nightly-refresh` edge fn
3. Build `partner-conversion-webhook` edge fn
4. Build internal admin dashboard (separate Next.js app)
5. AI insights edge fn calling Anthropic API
6. Mobile audit pass at 360px / 480px breakpoints
7. EAS Build config + production profile

## Linked docs

- `ARCHITECTURE.md` — backend security posture (BFF + RLS + idempotency + audit)
- `ROADMAP.md` — sprint planning, decision log
- `PROD_CHECKLIST.md` — prod-readiness scorecard with honest gap analysis
- `../klar-landing/README.md` — landing site setup
- `../klar-landing/BRAND.md` — KLAR voice and copy guidelines
