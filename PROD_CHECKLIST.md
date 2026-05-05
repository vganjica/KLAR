# KLAR — Production Readiness Checklist

> Honest assessment as of **2026-04-29**. Anything I've shipped is in [ROADMAP.md §1](ROADMAP.md). This file lists what's **still blocking prod** and **who has to unblock it** (you, Anthropic-the-AI can't sign contracts or buy domains).

## TL;DR — minimum viable prod ship

| Category | Status | Owner |
|---|---|---|
| App code (UI + flows) | ✅ ready, needs hardening pass | done |
| Database schema + RLS | ✅ ready | done |
| Edge functions (BFF) | ✅ ready, deployed once secrets land | done |
| **Flinks contract + customer ID** | ❌ blocking | **you** |
| **VoPay contract + sandbox credentials** | ❌ blocking | **you** |
| **Equifax production credentials** | ⚠️ have sandbox, need prod tier | **you** |
| **Apple App Store + Google Play accounts** | ❌ | **you** |
| **EAS Build setup** | ❌ | **you (one-time)** |
| **Sentry / observability** | ❌ | 30 min once DSN exists |
| **Push notifications (FCM + APNs)** | ❌ | **you (config)** + 1 day code |
| **Privacy policy + TOS pages** | ❌ | **lawyer + 30 min wiring** |
| **PIPEDA data export + delete-account** | ⚠️ schema ready, no UI | 1 day |
| **App store metadata + screenshots** | ❌ | **you** |
| **Security review** (your stated next step) | pending | **you (vendor)** |

**Realistic timeline to first store submission**: ~3 weeks if all 3rd-party accounts get approved on schedule. **Flinks alone takes 5–10 business days** of due diligence with their compliance team — start that today if you haven't.

---

## 1. What's actually shipped (verified working)

### Auth
- ✅ OTP via edge functions (Supabase + Twilio). Rate-limited, lockout, audited.
- ✅ Phone validation (E.164 NANP)
- ✅ Session hydration via `supabase.auth.setSession`
- ✅ Service-role grants survive `drop schema cascade` (added in init migration)

### Onboarding
- ✅ splash → promise → problem → goals → phone → otp → name → kyc → bank-detection → /local
- ✅ Personalised greetings using user's actual name
- ✅ KYC: First/Last name split, Canadian street regex, 13-province grid, postal validation
- ✅ Pre-fill bridge (Flinks Identity → onboarding store → KYC fields)

### Banking + payments
- ✅ Flinks Connect WebView → `flinks-authorize` + `flinks-ingest`
- ✅ AES-256-GCM encryption of `login_id_enc`
- ✅ Pay flow: Dashboard amount sheet → Pay tab → `payment-init` → `pay-review` → `payment-execute`
- ✅ Smart Split allocation algorithm (minimums first, then proportional)
- ✅ Idempotency keys (collapse retries to one charge)
- ✅ +25 KLAR Coins on successful Smart Split
- ⚠️ VoPay calls are **stubbed** — return success in 700ms. Real money never moves until `VOPAY_API_KEY` is set.

### Recommendations
- ✅ JSONLogic rules engine, sticky window, dismiss cooldowns, monthly impression caps
- ✅ Per-user accent-coloured glass card
- ✅ FCAC referral disclosure ("KLAR may earn a referral fee...")
- ✅ Click-fraud guard (3/ad/user/24h)
- ⚠️ Real ads only fire when user has cards/score — empty when neither (intended fallback)

### Store / KLAR Coins
- ✅ Append-only ledger with immutability trigger
- ✅ Redeem flow: sheet → edge fn → ledger debit → receipt with code
- ✅ Compensating refund entry on partial failure
- ✅ Idempotency replay returns cached response

### Local partners
- ✅ Voucher screen with 30-min countdown
- ✅ Promo code (real Flinks-supplied for some, generated for others)
- ✅ Share / map directions

### Credit score
- ✅ `credit-score-fetch` edge fn, 24h cache, 30-day delta
- ⚠️ Equifax sandbox = deterministic hash (660–899) until prod credentials land

### Notifications screen
- ⚠️ Mock feed only. Schema ready (`notifications` table), backend ingest not wired.

---

## 2. What's blocking prod — by category

### 2.1 Third-party accounts you must own

| Service | What you need | Lead time | Why blocking |
|---|---|---|---|
| **Flinks** | Production customer ID + instance | 5–10 business days (compliance review) | All bank data is mock without it |
| **VoPay** | Account + API key + biller mappings | 2–4 weeks (compliance + biller setup) | Pay All Together can't move money |
| **Equifax Inform Canada** | Production tier credit-score API | 2–6 weeks | Real scores needed for the credit-building rule |
| **Twilio** | Already configured ✅ | done | — |
| **Wealthsimple, MBNA, Neo partner agreements** | BD pipeline | weeks-months | Recommend-ad ships referrals to nobody until signed |
| **RevenueCat** | Account for in-app subscriptions (KLAR Pro) | <1 day | Pro paywall non-functional without it |
| **Apple Developer Program** | $99/yr | 1–2 days approval | App Store submission |
| **Google Play Console** | $25 one-time | 1 day | Play Store submission |
| **Sentry** | DSN (free tier OK to start) | 1 hour | No error visibility in prod without it |
| **FCM (Android push)** | google-services.json | 1 hour | No push notifications |
| **APNs (iOS push)** | Key + bundle ID | 1 hour | No push notifications |

### 2.2 Code I haven't shipped (intentionally — needs design or your input)

| Item | Estimate | Why deferred |
|---|---|---|
| **Insights tab** real data | 2 days | Needs Flinks Enrich payload contract; can't write blind |
| **Notifications** backend ingest | 1.5 days | Wait for push setup so we don't double-build |
| **Settings → connected banks** disconnect flow | 0.5 day | Needs `flinks-disconnect` edge fn |
| **Settings → loyalty programs** manual add | 0.5 day | Currently auto-detected only |
| **Data export (PIPEDA right of access)** | 1 day | New `request-data-export` edge fn → emails ZIP |
| **Delete account (PIPEDA right of erasure)** | 1 day | Cascade is in schema; needs auth + audit + soft-delete window |
| **Pay-success animation polish** | 0.5 day | Currently functional but plain |
| **Paywall RevenueCat integration** | 1 day | Once you have RC account |
| **AI insights** Claude API integration | 1.5 days | `ai-insights-generate` edge fn skeleton exists |
| **`flinks-nightly-refresh`** | 0.5 day | pg_cron + same shape as ingest |

### 2.3 Compliance / legal — needs a Canadian fintech lawyer

| Item | Owner |
|---|---|
| Privacy policy (PIPEDA + Quebec Law 25 compliant) | lawyer |
| Terms of service | lawyer |
| FCAC referral disclosure language sign-off | lawyer (current copy is reasonable but unreviewed) |
| FINTRAC registration as a money services business | **required if facilitating payments** |
| OSFI guidance applicable? | check with counsel — depends on partnership structure |
| Wording for the **automated decision-making disclosure** (Quebec Law 25) | required only if you turn on Phase 3 ML — rules engine is fine |
| Apple App Store Privacy Nutrition Label data collection list | done by you in App Store Connect |

### 2.4 Operational must-haves before first user

| Item | Estimate | Notes |
|---|---|---|
| **EAS Build configured** | 1 hour | `eas.json` + `expo build` profile |
| **Production Supabase project** | 1 hour | Separate from dev; sets up new secrets, migrations |
| **CI/CD** (GitHub Actions → EAS) | 2 hours | Auto-build on tag |
| **Internal admin dashboard** | 1.5 days | Required for partner #1 — see ROADMAP §3.7 |
| **Idempotency-key cleanup pg_cron** | 30 min | `delete from idempotency_keys where created_at < now() - interval '24h'` |
| **Sentry init in `_layout.tsx`** | 30 min once DSN is set |
| **Crash-free session targets** | n/a | Set after Sentry lands |

### 2.5 Hardening pass before security audit

These are things a security review will flag — fix them now and the audit goes faster:

- [ ] **Rotate all secrets** in `.env` and Supabase that have been pasted in chat history
- [ ] **`VELO_ALLOWED_ORIGINS`** — set to your real web domain in prod (currently `*`)
- [ ] **All edge functions** redeployed with `--no-verify-jwt` (we verify JWT inside) — already documented; verify each one
- [ ] **Service-role key** never logged anywhere (audit `console.log` calls — currently clean)
- [ ] **Idempotency cleanup cron** — keys never expire today; PII slowly accumulates
- [ ] **`auth_attempts` retention** — currently grows forever; add a 90-day pg_cron sweep
- [ ] **`bank_transactions` retention** — 12-month sliding window; PIPEDA minimisation
- [ ] **Rate-limit IP-based** — tighten further for prod (currently per-phone primarily)
- [ ] **Webhook signature verification** for VoPay + RevenueCat — must NOT trust unsigned bodies
- [ ] **`partner-conversion-webhook`** S2S signature scheme (HMAC + ts) — designed in ROADMAP §3.7

---

## 3. The minimum viable launch path

If you want to ship something real users can use, in priority order:

1. **Today**: kick off Flinks + VoPay applications. Both have lead time.
2. **Day 1–3** (while waiting on contracts):
   - EAS Build setup, internal TestFlight / Play Internal Testing builds work
   - Sentry init
   - Privacy policy / TOS placeholder routes (lawyer drafts in parallel)
   - Production Supabase project with migrations applied + secrets set
3. **Day 4–10** (as Flinks unblocks):
   - Wire Flinks ingest end-to-end against your real customer ID
   - Insights tab against real Enrich payloads
   - Push notification setup
4. **Day 11–20** (as VoPay unblocks):
   - Wire `payment-execute` against live VoPay
   - Test PAD agreement flow with internal team
   - Onboard 1–2 partner ads (Wealthsimple TFSA is easiest — you already have copy)
5. **Day 21+**: TestFlight beta with friends, then first 50 users.
6. **Then**: security audit. **Don't audit before this** — you'll just pay to find rust we already know about.

---

## 4. What I can do that doesn't need your unblock

If you want me to keep coding while you handle accounts, I can:

- ✅ **Insights tab** with mock data shaped exactly like Enrich's payload (so the swap is one file change)
- ✅ **PIPEDA data export + delete-account** flows (edge fns + UI)
- ✅ **`flinks-nightly-refresh`** + pg_cron schedule
- ✅ **Idempotency / auth_attempts cleanup crons**
- ✅ **Sentry wrapper module** (DSN reads from env, init in `_layout`)
- ✅ **Push notification service module** (Expo Notifications + permission flow + token persistence)
- ✅ **Settings → connected banks** disconnect UI + edge fn
- ✅ **Internal admin dashboard** (a separate Next.js or Expo Web app reading the same Supabase)
- ✅ **Webhook signature scheme** for VoPay / RevenueCat / partner conversions
- ✅ **AI insights** edge fn calling Claude API
- ✅ **EAS config + production Supabase migration**

Tell me which of these to pick up next. My recommendation: **PIPEDA flows + Sentry wrapper + idempotency cron** in one batch — they're all small, all required for prod, and don't depend on any third-party account.

---

## 5. Things that are NOT blocking despite feeling like they are

- Insights tab being mock — fine for v1; users won't notice if recommend-ad and dashboard are sharp
- Goals tab not affecting backend — set on profile, doesn't gate anything; fix in Sprint 5
- KLAR LOCAL partners table being mock — partner offers aren't a v1 differentiator
- Notification feed being mock — push notifications matter more than the in-app feed for v1
- Pro features (Family Sharing etc) — most users won't redeem; can ship as "Coming Soon"

---

## 6. Bottom line

**The product is functionally complete in terms of architecture and core flows.** What's missing is **business plumbing** — third-party accounts, legal review, app store presence — and that's plumbing **only you can install**.

Tell me which group from §4 to ship next, or hand me a specific user-facing bug if you've found one. I'm not going to pretend a security audit will pass without these gaps closed — be honest with the auditor about what's stubbed and they'll respect you more for it.
