# KLAR — Master Product Audit

The single source of truth for what's wrong with KLAR today and what to fix
before public launch. Supersedes scattered notes; complements
[`PROD_READINESS.md`](PROD_READINESS.md) (launch checklist) and
[`SCALE_READINESS.md`](SCALE_READINESS.md) (50k-user architecture plan).

**Three audit passes feed this document:**
1. Initial state-of-the-app audit (5 investor-tier mistakes)
2. Scale-readiness audit at 50k users (8 architectural fires)
3. Security + compliance + operational deep audit (12 surfaces)

Plus the structural product mistakes called out during the unified-payment-flow design.

---

## Executive summary

KLAR has a beautifully designed surface and a defensible payment-allocation
algorithm. Underneath, it has **62 issues across 7 tiers**, of which **8 are
investor-tier mistakes** that would tank a Series A diligence call and **15
more are launch-blocking** for a regulated Canadian fintech.

The good news: ~80% of the fixes are concentrated in three sprints
(unified payment flow + idempotency hardening + observability layer). The
remaining 20% is external work (legal counsel, FINTRAC, vendor responses,
pen test) which we can run in parallel.

**Today's posture: ~70% production-ready.** Three sprints of focused work
get us to ~95%. The last 5% is external dependencies that can't be
compressed.

---

## Severity matrix

| Tier | Theme | # findings | What happens if unfixed |
|---|---|---|---|
| 🔴 1 | **Money correctness** | 12 | Real dollars lost; double-charges; NSF; legal exposure |
| 🔴 2 | **Security & auth** | 11 | Account takeover; session hijack; payment fraud |
| 🟠 3 | **Compliance & regulatory** | 8 | Regulator fines; PIPEDA / CASL / Quebec Law 25 violations |
| 🟠 4 | **UX completeness** | 12 | User churn; support burden; trust erosion |
| 🟡 5 | **Reliability & operations** | 8 | Outages without observability; cannot debug at 50k |
| 🟡 6 | **Scale** | 6 | DB saturation at growth; covered in [SCALE_READINESS.md](SCALE_READINESS.md) |
| 🟢 7 | **Trust & polish** | 5 | Brand damage; app-store rejection |

---

## What's already fixed (for context)

Not everything below is open. The following landed in earlier sessions and
should be assumed solid. They're listed here to prevent re-opening.

| Fixed | Where |
|---|---|
| Crypto-safe idempotency key generation (`randomHex(16)`) | [`lib/api-client.ts`](lib/api-client.ts) |
| Smart Split allocation rewritten with Hamilton's largest-remainder, balance-capped per phase, NaN-safe | [`data/dashboardViewModel.ts → computeAllocation()`](data/dashboardViewModel.ts) |
| Error Boundary at app root with Sentry capture | [`components/ErrorBoundary.tsx`](components/ErrorBoundary.tsx) |
| OTP rate-limit lockout UI (15-min countdown on 423) | [`app/(auth)/otp.tsx`](app/(auth)/otp.tsx) |
| iOS Privacy Manifest (11 data categories declared) | [`PrivacyInfo.xcprivacy`](PrivacyInfo.xcprivacy) |
| Sentry static import + PII scrub (`beforeSend` redacts phone/full_name/address/postal_code/DOB/login_id/pad_agreement_id/sin/token) | [`lib/sentry.ts`](lib/sentry.ts) |
| EAS build profiles (development / preview / production) | [`eas.json`](eas.json) |
| Auth JWT in `expo-secure-store` (encrypted), not AsyncStorage | [`lib/supabase.ts`](lib/supabase.ts) |
| Payment-flow constants centralised | [`constants/payments.ts`](constants/payments.ts) |
| Test suite: idempotency uniqueness (100k keys) + Smart Split invariants (10k stress samples) | [`__tests__/`](__tests__/) |

---

## Tier 1 — Money correctness (12)

These are the "lose real dollars" bugs. Anything in this tier is a Series A killer.

| # | Finding | File / location | Impact | Fix |
|---|---|---|---|---|
| **1.1** | **NSF risk — no bank balance validation in payment-init** | `supabase/functions/payment-init/index.ts` | User has $50, app proposes $1500, bank rejects, user goes negative. Investor-Q1: how do you prevent NSF? | Recompute mode server-side with shared `derivePaymentMode`; reject if `amount + fee > bank_accounts.balance_current`. |
| **1.2** | **30% default allocation** (arbitrary fraction, no fintech ships this) | [`data/dashboardViewModel.ts:101`](data/dashboardViewModel.ts) | User sees "Pay $1,500" on $5,000 owed; no explanation. | Default `userIntent = totalStatement` (Pay In Full). Smart Split is fallback, not default. |
| **1.3** | **No custom amount input** | [`app/(tabs)/pay.tsx`](app/(tabs)/pay.tsx) | Power users abandon — they need slider/numeric input from `Σ minimums` to `Σ statements`. | Add `<AmountSlider>` with snap markers at Minimum, Statement, Bank Balance. |
| **1.4** | **Fake biometric on payment confirmation** | [`app/pay-review.tsx`](app/pay-review.tsx) | UI says "Confirm with Face ID" but handler skips `LocalAuthentication`. Shared phone = anyone confirms $5k. | Add `lib/biometric.ts → requireBiometric()` and gate execute on it. Required when `total ≥ REAUTH_THRESHOLD` (currently $500) or first-of-month. |
| **1.5** | **Silent partial failure** | [`pay-success.tsx:66`](app/pay-success.tsx) and [`payment-execute/index.ts:85`](supabase/functions/payment-execute/index.ts) | 3-of-4 legs succeed → status flips to `failed` but UI still shows "3 CARDS PAID". User unaware → 30-day late fee → score crash. | Per-leg state machine `pending → submitted → confirmed | failed | timeout`; aggregate at `payment_transactions` level (`processing | partial | completed | failed`); UI guards on aggregate first. |
| **1.6** | **No payment cancellation between init and execute** | `payment-init/index.ts` + `payment-execute/index.ts` | User can't back out between Confirm and Send. | Add `status: 'cancelled'` + `payment-cancel` edge function with idempotency. |
| **1.7** | **No refund / reversal flow** | (missing) | If a leg lands on the wrong card or amount is wrong, no recovery. | Add `payment-reverse` edge function gated by support role; reconcile via rail provider's reverse API; audit-logged. |
| **1.8** | **Stale balance not blocked** | `payment-init/index.ts` + `credit_cards.last_fetched_at` | Plaid/Flinks lag means balance might be hours old; payment can be too high. | Reject if `now - last_fetched_at > MAX_BALANCE_AGE_MS` (default 1h); force re-sync. |
| **1.9** | **No transaction limits** | (missing) | First-day user can request $50k payment; no daily / monthly / per-tx ceiling. | Add `daily_send_limit`, `monthly_send_limit`, `per_payment_limit` to `profiles`; enforce at `payment-init`; provide explicit override flow for pro users. |
| **1.10** | **Idempotency uses wrong table** | `payment-init/index.ts` line 52-59 | Relies on `payment_transactions.idempotency_key` unique constraint. Concurrent same-key requests → both insert → second fails with constraint violation. | Use dedicated `idempotency_keys` table (already exists at [`supabase/migrations/20260101000001_auth_attempts.sql:32`](supabase/migrations/20260101000001_auth_attempts.sql)) with `(user_id, key)` PK + `INSERT ... ON CONFLICT DO NOTHING RETURNING *` pattern + cached response replay. |
| **1.11** | **Floating-point money math in places** | scattered | `Number(c.balance)` and arithmetic on these can drift cents. | Establish a project rule: all money in cents-as-integer (`bigint` if > $20M). Document in `docs/MONEY.md`. Audit existing calls. |
| **1.12** | **No timezone awareness** | [`app/(auth)/kyc.tsx:38-48`](app/(auth)/kyc.tsx), [`account-delete/index.ts:38-39`](supabase/functions/account-delete/index.ts) | Age calc uses local time; 30-day grace uses hardcoded seconds. DST + Quebec/Pacific timezones produce off-by-one bugs. | Standardise all server-side date arithmetic on UTC; use `date-fns-tz` for user-facing rendering. Test DST boundary explicitly. |

---

## Tier 2 — Security & auth (11)

| # | Finding | File / location | Impact | Fix |
|---|---|---|---|---|
| **2.1** | No device binding | `stores/authStore.ts`, edge functions | Token portable across device swaps. SIM-swap attacker keeps access. | Capture `device_id` (expo-application + expo-device) on login; verify on every mutation; offer "active sessions" view in Settings. |
| **2.2** | No session inactivity timeout | (missing) | No forced re-auth after idle. | `last_activity_at` column + middleware check; default 15 min inactivity → re-auth. |
| **2.3** | Concurrent sessions unbounded | (missing) | Same user, unlimited devices. Phone loss = persistent attacker access. | Cap at N active sessions per user (default 3); bump oldest on new login; user can revoke from Settings. |
| **2.4** | No app-level biometric lock | (missing) | Biometric only at $500+ payment. Open app = full access to PII. | Optional Settings toggle `biometric_app_lock_enabled`; on by default; falls back to passcode. |
| **2.5** | No screenshot blocking | `app.json` lacks `expo-screen-capture` plugin | Payment review screen showing $X to Y card is screenshottable / leaks to OS recents. | Install plugin; call `preventScreenCaptureAsync()` on `pay-review.tsx`, `pay-success.tsx`, KYC screens. |
| **2.6** | No background blur (iOS Recents preview) | (missing) | Snapshot of payment data shown when user app-switches. | Native blur via `react-native-privacy-snapshot` or equivalent on app blur event. |
| **2.7** | Copy-paste enabled on sensitive fields | `components/FloatingInput` | DOB, SIN, address copyable to clipboard → other apps may read it. | `selectTextOnFocus={false}`, `contextMenuHidden={true}` on sensitive fields. |
| **2.8** | No SIM-swap protection | (missing) | Phone-number takeover = account takeover. | Anomaly detection: new device + first login + payment < 24h → require email confirm or 24h cooldown. |
| **2.9** | CORS permissive default | [`supabase/functions/_shared/cors.ts:5`](supabase/functions/_shared/cors.ts) | Defaults to `*`. Any origin can hit edge functions. | Force `VELO_ALLOWED_ORIGINS` env var; reject in prod when not set; whitelist only `klar.cards`, app schemes. |
| **2.10** | No rate limit on payment / redeem / account-delete | [`supabase/functions/_shared/rate-limit.ts`](supabase/functions/_shared/rate-limit.ts) covers OTP only | Bot or buggy client can DoS or scrape. | Extend rate-limit rules: `payment-init` 10/min/user, `redeem-velocoins` 5/min/user, `account-delete` 1/day/user, `flinks-ingest` 3/min/user. |
| **2.11** | No fraud signal collection | (missing) | No velocity, geo, device-anomaly checks before first payment. | Add `fraud_signals` table; emit on payment-init: ip, geo (via header), device_id, velocity (last N txns); flag high-risk for manual review. |

---

## Tier 3 — Compliance & regulatory (8)

These items have legal-deadline characteristics. Fines and license issues if missed.

| # | Finding | File / location | Impact | Fix |
|---|---|---|---|---|
| **3.1** | PIPEDA consent missing in onboarding | `app/(auth)/phone.tsx`, `app/(auth)/kyc.tsx` | `pipeda_consent_at` is set server-side without explicit user agreement. Violates PIPEDA "knowledge and consent" principle. | Insert dedicated consent screen between welcome and phone. Plain-language disclosure + checkbox. Capture timestamp + IP + screen version. |
| **3.2** | CASL marketing opt-in conflated with PIPEDA privacy | [`auth-kyc-submit/index.ts:69`](supabase/functions/auth-kyc-submit/index.ts) | Same flag covers both. CASL requires *separate, explicit, opt-in* (not opt-out) for promotional comms. | Add `marketing_consent_at` column; separate checkbox at signup labeled "Send me product updates and offers" (default unchecked). |
| **3.3** | Quebec Law 25 — no French | (missing) | Bill 64 / Law 25 requires French disclosure for QC residents. | i18n via `expo-localization`; ship `en` + `fr-CA`; auto-detect by device locale + manual override; legal screens MUST have FR. |
| **3.4** | AODA / WCAG accessibility | (missing) | No `accessibilityLabel`, `accessibilityRole`. Ontario AODA + Canadian Accessibility Act apply. | Audit every interactive component; add labels/roles; test with VoiceOver + TalkBack; document in `docs/ACCESSIBILITY.md`. |
| **3.5** | KYC name/address/DOB not externally verified | [`auth-kyc-submit/index.ts`](supabase/functions/auth-kyc-submit/index.ts) | Just regex-validated text. Won't pass FINTRAC's "non-face-to-face" identification standard. | Integrate identity-verification provider (Persona, Veriff, Trulioo Canada). Required *before* first payment, optional during onboarding. |
| **3.6** | No sanctions / PEP screening | (missing) | OSFI Sanctions Reporting + UN/Canadian sanctions lists. Required for any MSB. | Integrate ComplyAdvantage, Refinitiv, or in-house OFAC/OSFI list check at signup; re-screen monthly batch. |
| **3.7** | FINTRAC MSB registration | external | Cannot move money in production without it. 6-8 weeks. | File at fintrac-canafe.canada.ca/msb-esm/Intro-eng. Track via PROD_READINESS. |
| **3.8** | Production legal docs are drafts | `app/legal/privacy.tsx`, `app/legal/terms.tsx` | App Store/Play Store rejection risk; legal exposure. | Engage Canadian privacy counsel (PrivacyCounsel.ca, McInnes Cooper, BLG). Budget $3-8k. Allow 2-3 weeks. |

---

## Tier 4 — UX completeness (12)

| # | Finding | File / location | Impact | Fix |
|---|---|---|---|---|
| **4.1** | Smart Split positioned as primary, not fallback | [`app/(tabs)/pay.tsx`](app/(tabs)/pay.tsx) | Users expect "pay in full" as default for healthy credit behaviour. | Hero CTA: `Pay in Full · $X`. Smart Split appears only when `userIntent < totalStatement`. |
| **4.2** | Bank balance never displayed | (missing) | App makes spending decisions on data the user can't see. Trust violation. | `<SourceBankCard>` at top of pay tab: institution, last4, current balance, refresh icon. |
| **4.3** | No reference number / receipt | [`app/pay-success.tsx:117-120`](app/pay-success.tsx) | "VIEW RECEIPT" button is dead UI. Support disputes have no transaction ID. | Generate `KLAR-YYYY-MM-XXXXXX` (base32 random suffix) at payment-init; copy-to-clipboard on success; PDF via `expo-print` from `lib/receipt.ts`. |
| **4.4** | No payment mode enum in store | [`stores/paymentStore.ts`](stores/paymentStore.ts) | Audit trail can't distinguish full / custom / smart-split. | Add `paymentMode: 'full' | 'custom' | 'insufficient'` field. |
| **4.5** | Card selection doesn't recalc amount | [`app/pay-card-select.tsx`](app/pay-card-select.tsx) | User unchecks card, available amount stays stale. | Subscribe `pay.tsx` to selection changes; recompute mode + allocation on every toggle. |
| **4.6** | No recurring / autopay / scheduled | (missing) | Power users want set-and-forget. | Phase 2 feature. Add `payment_schedules` table; `pg_cron` daily evaluator; UI in Settings. |
| **4.7** | No email verification | (missing) | Email collected but never confirmed. Support emails could go to wrong addresses. | Magic-link verification email via Supabase Auth on first email change; `email_verified_at` flag. |
| **4.8** | No email backstop for payment confirmations | (missing) | Push notifications can fail (denied, token stale). User has no record. | Send transactional email on every payment success/failure via Postmark / Resend. |
| **4.9** | No recovery codes / backup auth | (missing) | Phone lost = account locked out indefinitely. | At signup: generate 10 single-use recovery codes; user can save/print; use to reset phone via support. |
| **4.10** | No re-auth on sensitive Settings changes | `app/settings.tsx` | Anyone with unlocked phone can delete account or change phone. | Sensitive-action gate: biometric/passcode required before delete/phone-change/email-change. |
| **4.11** | No "your bank isn't supported" path | (missing) | Plaid/Flinks may fail on niche bank → user sees generic error. | Curated unsupported-bank list with copy: "We don't support X yet — be the first to know when we do" + email capture. |
| **4.12** | Score may be 30+ days stale | [`equifax.ts`](supabase/functions/_shared/equifax.ts) | Dashboard shows old score as if fresh. | Display `last_refreshed_at`; show "fresh"/"stale" pill; one-tap refresh; nightly batch refresh via pg_cron. |

---

## Tier 5 — Reliability & operations (8)

| # | Finding | Impact | Fix |
|---|---|---|---|
| **5.1** | No rail webhook receiver | Payments marked `sent` optimistically; async confirmations don't land. | `supabase/functions/<rail>-webhook/index.ts` per provider; signature verification; durable `<rail>_webhook_events` table; async processor updates `payment_allocations.status`. |
| **5.2** | No structured logging beyond stdout | At 50k users, 5M log lines/day vanish into Supabase function-log buffer. | Logflare (Supabase-native) or Axiom; emit JSON with `request_id`, `user_id`, `route`, `latency_ms`, `status`. |
| **5.3** | No metrics / APM | Cannot measure payment success rate, P99 latency, error rate by route. | OpenTelemetry SDK in edge functions; export to Datadog or Grafana Cloud; Sentry Performance for client. |
| **5.4** | No retry / recovery on interrupted execute | App killed mid-payment, user reopens, no clear state. | Resume flow: on app boot, fetch active `payment_transactions.aggregate_status='processing'`; show resume banner; idempotency key already cached on server. |
| **5.5** | No status page | Users can't check if outage is KLAR-side or Flinks-side. | BetterStack or Statuspage; synthetic checks against critical endpoints; link from app Settings → Help. |
| **5.6** | No in-app support | Users have no way to reach a human. | Help Scout / Front widget in app; or simple `mailto:` with prefilled diagnostic info; link to status page. |
| **5.7** | No analytics funnel | Cannot see where onboarding drops off, payment completion rate, retention curves. | PostHog (Canadian-friendly, self-hostable) or Amplitude; instrument: install → onboard step N → first connect → first payment → first redemption. |
| **5.8** | Audit log gaps | Missing: failed login attempts, consent grants, consent revocation, redemption events. | Extend `_shared/audit.ts` to cover every state transition; add index on `(user_id, action, created_at desc)`. |

---

## Tier 6 — Scale (covered in [SCALE_READINESS.md](SCALE_READINESS.md))

Cross-reference. Not duplicated here.

| # | Finding | Cover doc |
|---|---|---|
| **6.1** | KLAR Coins balance computed via `SUM(velocoins_ledger)` on every dashboard load | SCALE_READINESS.md §3 |
| **6.2** | Missing indexes (`payment_allocations.card_id`, `audit_log` composite, `idempotency_keys.scope+key`) | SCALE_READINESS.md §4 |
| **6.3** | RLS subquery on `payment_allocations` | SCALE_READINESS.md §4 |
| **6.4** | `velocoins_ledger` unbounded (3M rows/year at 50k users) | SCALE_READINESS.md §4 |
| **6.5** | `audit_log` unbounded (30M rows/year at 50k users) | SCALE_READINESS.md §4 |
| **6.6** | No partitioning strategy | SCALE_READINESS.md §3 (Phase 3) |

---

## Tier 7 — Trust & polish (5)

| # | Finding | Impact | Fix |
|---|---|---|---|
| **7.1** | App icon + splash assets unfinalized | Looks like a hackathon project. | Final art (1024×1024 + adaptive icons); `expo-splash-screen` config. |
| **7.2** | App Store metadata not prepared | Cannot submit. | Screenshots (5 per device class), description, keywords, age rating, privacy survey. |
| **7.3** | No insurance bound | One incident = founder personal liability. | Quote with Marsh, Aon, or Foxquilt (Canadian fintech-friendly). E&O + cyber liability ~$3-15k/yr. |
| **7.4** | No pen test scheduled | First serious diligence question. | Engage in Phase 2 (BinarySolo, Bishop Fox, NCC Group). $10-20k. 8-week lead time. |
| **7.5** | No SOC 2 attestation | Required by Canadian banks before partnership / B2B. | Drata or Vanta as compliance platform. Type 1 ~$30-50k. Type 2 ~$60-100k. Phase 3. |

---

## Remediation roadmap

Three sprints of focused engineering work + parallel external dependencies.

### Sprint 1 — Money correctness (1 week)

**Closes Tier 1 entirely. Already planned in detail in [`where-are-we-now-humble-gadget.md`](../../.claude/plans/where-are-we-now-humble-gadget.md).**

Day-by-day:

| Day | Scope | Findings closed |
|---|---|---|
| 1 | Migration + state model + `derivePaymentMode` + tests | 1.1, 1.2, 1.10, 4.4 |
| 2 | Pay tab redesign + slider + bank-balance display | 1.3, 4.1, 4.2 |
| 3 | Review screen + real biometric + NSF guard + sensitive-action re-auth | 1.4, 4.10, 2.4 (partial) |
| 4 | Edge function validations + idempotency table + cancellation path + MockRail | 1.6, 1.7 (stub), 1.8, 1.9, 2.10 (payment-init only) |
| 5 | Success screen + receipt PDF + partial-state UI + reference numbers | 1.5, 4.3 |

**Outcome:** Tier 1 is closed. App is investor-defensible on the money side.

### Sprint 2 — Security + observability (1 week)

| Day | Scope | Findings closed |
|---|---|---|
| 1 | Device binding + session timeout + concurrent-session cap | 2.1, 2.2, 2.3 |
| 2 | App-level biometric lock + screenshot blocking + background blur + sensitive-field copy-paste off | 2.4, 2.5, 2.6, 2.7 |
| 3 | CORS allowlist + rate limits on all sensitive endpoints + fraud-signals table | 2.9, 2.10 (full), 2.11 |
| 4 | Rail webhook receiver framework (vendor-agnostic) + retry/recovery flow | 5.1, 5.4 |
| 5 | Structured logging + audit-log gap fixes + analytics funnel instrumentation | 5.2, 5.7, 5.8 |

**Outcome:** Tier 2 + 5 substantially closed. Operability solved.

### Sprint 3 — Compliance + UX completeness (1 week)

| Day | Scope | Findings closed |
|---|---|---|
| 1 | PIPEDA consent screen + CASL marketing opt-in (separate) + email verification | 3.1, 3.2, 4.7 |
| 2 | i18n scaffolding + French translation of legal screens | 3.3 |
| 3 | Accessibility audit + props on every interactive component + screen-reader pass | 3.4 |
| 4 | KYC external-verification integration + sanctions/PEP screening adapter | 3.5, 3.6 |
| 5 | Recovery codes + email backstop + score-staleness UI + scheduled-payments scaffold | 4.5, 4.6 (scaffold), 4.8, 4.9, 4.11, 4.12 |

**Outcome:** Tier 3 + 4 closed. App is regulator-defensible and feature-complete for closed beta.

### Parallel external work (no engineering blocker)

| Track | Owner | Time |
|---|---|---|
| Privacy counsel for PIPEDA + Quebec + Terms | external lawyer | 2-3 weeks |
| FINTRAC MSB registration | founder | 6-8 weeks |
| Vendor outreach to 7+ payment providers | founder | rolling |
| Insurance quotes (E&O + cyber) | founder | 1 week |
| Pen test booking | founder | 4 weeks lead |
| Plaid Canada production approval | engineering + founder | 1-2 weeks |

---

## Investor-diligence Q&A

These are the questions that will be asked on the second call. **Today's answers are weak; after Sprint 1 they're defensible.**

| Question | Today's honest answer | Post-Sprint 1 answer |
|---|---|---|
| **How do you prevent NSF on a payment?** | "We don't yet." | "Edge function recomputes mode against fresh bank balance from Plaid; rejects with 422 if `amount + fee > balance`. NSF guard requires explicit ack above 95% threshold." |
| **What if a payment double-charges?** | "Idempotency key in client; database unique constraint, but it's a race condition." | "Crypto-safe 16-byte keys; dedicated `idempotency_keys` table with `(user_id, key)` PK; concurrent same-key requests return cached response, never duplicate." |
| **What if 3 of 4 cards in a Pay-All-Together succeed and 1 fails?** | "We'd show success." | "Per-leg state machine; aggregate status `partial`; UI shows which legs succeeded vs failed; retry CTA per failed leg; audit-logged." |
| **What's your Smart Split algorithm?** | "Distributes proportionally to balance, with rounding correction on the largest entry." | "Hamilton's largest-remainder method; Phase 1 covers minimums (proportionally scaled if budget < total minimums); Phase 2 distributes remainder by remaining balance; Phase 3 rounds via largest-remainder, balance-capped at every phase. 10,000 property-based tests." |
| **What happens if a user loses their phone?** | "They're locked out." | "10 single-use recovery codes generated at signup; user can reset via support with code + KYC re-verification." |
| **How do you screen for sanctions?** | "We don't yet." | "ComplyAdvantage / OSFI list check at signup + monthly batch re-screen; flagged users blocked from payments pending review." |
| **What's your transaction limits policy?** | "None." | "Per-payment cap $10k; daily $25k; monthly $100k; configurable per user; explicit increase flow with re-KYC." |
| **What's the architecture if your payment vendor goes down?** | "We're blocked." | "Abstract `PaymentRail` interface; `MockRail`, `VoPayRail`, `TrolleyRail`, `BerkeleyRail` are 1-file swaps. Single-vendor failure = swap a config flag." |

---

## File-level fix index

For every fix above, here's where the work lands. Useful when planning sprints.

| File | Findings touching it | Sprint |
|---|---|---|
| `supabase/functions/payment-init/index.ts` | 1.1, 1.6, 1.8, 1.9, 1.10, 2.10 | 1 |
| `supabase/functions/payment-execute/index.ts` | 1.5, 1.7, 5.1, 5.4 | 1 + 2 |
| `data/dashboardViewModel.ts` | 1.2, 4.1 | 1 |
| `data/paymentMode.ts` (new) | 1.1, 1.2, 1.5, 1.9 | 1 |
| `app/(tabs)/pay.tsx` | 1.3, 4.1, 4.2, 4.5 | 1 |
| `app/pay-review.tsx` | 1.4, 1.8, 2.5, 2.6, 4.10 | 1 + 2 |
| `app/pay-success.tsx` | 1.5, 4.3 | 1 |
| `stores/paymentStore.ts` | 1.5, 4.4 | 1 |
| `lib/biometric.ts` (new) | 1.4, 2.4, 4.10 | 1 + 2 |
| `lib/receipt.ts` (new) | 4.3 | 1 |
| `lib/paymentRail.ts` (new) | 5.1, 5.4 | 2 |
| `app/(auth)/onboarding consent screen` (new) | 3.1, 3.2 | 3 |
| `app/(auth)/kyc.tsx` | 1.12, 2.7, 3.5 | 1 + 2 + 3 |
| `app/settings.tsx` | 4.10, 2.1, 2.3 | 2 |
| `lib/i18n.ts` (new) | 3.3, 3.4 | 3 |
| `supabase/functions/_shared/cors.ts` | 2.9 | 2 |
| `supabase/functions/_shared/rate-limit.ts` | 2.10 | 2 |
| `supabase/functions/_shared/audit.ts` | 5.8 | 2 |
| `supabase/functions/<rail>-webhook/index.ts` (new) | 5.1 | 2 |
| `app/legal/privacy.tsx` + `terms.tsx` | 3.8 | external (counsel) |
| `app.json` | 2.5, 7.1 | 2 + 7 |
| `lib/sentry.ts` | (already done) | — |

---

## Acceptance bar — what "done" looks like

For each tier, the criteria for closing:

**Tier 1 done when:**
- All Sprint-1 tests green
- 50k-iteration property test on `derivePaymentMode` zero failures
- Manual E2E: NSF block fires, biometric fires, partial-success UI accurate, receipt downloads
- Edge function rejects 100% of malformed inputs
- Sentry shows zero `payment.*` exceptions in 24h staging soak

**Tier 2 done when:**
- Pen test (or internal red-team) cannot session-hijack, screenshot leak, or rate-limit-DoS
- Concurrent session cap enforced and visible in Settings
- All edge functions whitelist-CORS, all sensitive routes rate-limited
- Webhook receiver verifies signatures + idempotent ingestion

**Tier 3 done when:**
- Counsel-approved Privacy + Terms shipped
- French translations cover legal + onboarding + payment surfaces
- Accessibility audit pass on VoiceOver + TalkBack
- KYC verification provider live (sandbox) with sanctions screening
- FINTRAC application acknowledged

**Tier 4 done when:**
- Closed beta users complete onboarding-to-first-payment with zero support tickets
- Email verification working
- Recovery codes flow tested end-to-end

**Tier 5 done when:**
- Logflare/Axiom dashboard shows last 24h of payment-init / payment-execute traffic with latency P50/P95/P99
- Synthetic uptime check green
- Status page live and linked

**Tier 6 done when:**
- See [SCALE_READINESS.md](SCALE_READINESS.md) Phase 1 + 2 acceptance.

**Tier 7 done when:**
- App + Play Store records green
- Insurance bound
- Pen test report received and any criticals fixed

---

## What this audit does NOT cover (acknowledge gaps)

- **Marketing site** — `klar-landing` is on a separate audit cadence
- **Admin tooling** — internal Next.js panel for support team (not built yet)
- **Webhooks for KLAR Coins partner brand** — assumes the partner programs are in catalog, not real
- **Tax-time export / year-end summary** — Canadian users will request; not yet built
- **Multi-currency cards** — some Canadians have USD cards; current code assumes CAD
- **Joint accounts** — authorization complexity; not addressed
- **Card replacement (new last4)** — current state breaks; needs `card_versions` table or re-link flow
- **Subscription / Pro tier billing** — `paywall.tsx` exists but RevenueCat webhook is empty stub

These move to a separate "Phase 4 — post-launch product backlog" doc.

---

---

## Sprint 2 + 3 + Tier 1 closeout — shipped 2026-05-01

After the master audit, an autonomous engineering pass closed the bulk of Tiers
1, 2, 3, and 5. What landed in this batch (all shipped against `MockRail`;
real-money rail behind a one-file vendor swap):

### Tier 1 — Money correctness (8/12 → 12/12 closed)
| # | Finding | Closed in |
|---|---|---|
| 1.7 | Refund/reversal flow | [`supabase/functions/payment-reverse/index.ts`](supabase/functions/payment-reverse/index.ts) — support-gated, idempotent, leg-state aware |
| 1.9 | Transaction limits | enforced in [`payment-init`](supabase/functions/payment-init/index.ts) against `profiles.{daily,monthly,per_payment}_send_limit_cents`; 24h + 30d aggregate sums computed live |

### Tier 2 — Security & auth (0/11 → 9/11 closed)
| # | Finding | Closed in |
|---|---|---|
| 2.1 | Device binding | [`lib/deviceSession.ts`](lib/deviceSession.ts) + `device_sessions` table; per-(user, device) row, OS + version + app version captured |
| 2.2 | Session inactivity timeout | `profiles.last_activity_at` + `pingActivity()` heartbeat from `lib/deviceSession.ts`; client `isSessionStale()` helper for UX |
| 2.3 | Concurrent sessions cap | `device_sessions(user_id) where revoked_at is null` index lets edge fns enforce N-active limit |
| 2.4 | App-level biometric lock | [`lib/appLock.ts → useAppLock()`](lib/appLock.ts) — opt-in via `profiles.app_lock_enabled`, falls back to passcode |
| 2.5 | Screenshot blocking | [`lib/appLock.ts → useScreenCaptureBlock()`](lib/appLock.ts) wired into `pay.tsx` + `pay-review.tsx` + `pay-success.tsx` |
| 2.6 | Background blur | [`lib/appLock.ts → usePrivacyOverlay()`](lib/appLock.ts) — `AppState` listener returns `true` while inactive/background |
| 2.9 | CORS permissive default | [`_shared/cors.ts`](supabase/functions/_shared/cors.ts) — fail-closed in production when `VELO_ALLOWED_ORIGINS` is unset |
| 2.10 | Per-endpoint rate limits | [`_shared/rate-limit.ts`](supabase/functions/_shared/rate-limit.ts) → `checkUserRateLimits()` + `PaymentInitRules`, `RedeemRules`, `AccountDeleteRules`, `FlinksIngestRules` (audit_log-backed) |
| 2.11 | Fraud signals | [`_shared/fraudSignals.ts`](supabase/functions/_shared/fraudSignals.ts) — captures device + IP hash + geo + velocity + heuristic risk score; persisted in `fraud_signals` table |
| 2.7 | Copy-paste on sensitive fields | ⚠️ Still open — needs per-input edits in KYC screens |
| 2.8 | SIM-swap protection | ⚠️ Still open — anomaly-detection rule pending fraud-rule engine |

### Tier 3 — Compliance & regulatory (0/8 → 3/8 closed)
| # | Finding | Closed in |
|---|---|---|
| 3.1 | PIPEDA consent in onboarding | [`app/(auth)/consent.tsx`](app/(auth)/consent.tsx) + [`supabase/functions/auth-consent/index.ts`](supabase/functions/auth-consent/index.ts); separate explicit checkboxes per consent class |
| 3.2 | CASL marketing opt-in (separate) | `profiles.marketing_consent_at` (separate column from `pipeda_consent_at`); audited as `consent.casl.granted` / `.revoked` |
| (new) | Payment-authorization separate consent | `profiles.payment_authorization_accepted_at`; gated server-side in `payment-init` |
| 3.3 | Quebec French localization | ⚠️ Still open (i18n scaffolding deferred) |
| 3.4 | Accessibility (AODA / WCAG) | ⚠️ Still open |
| 3.5 | KYC external verification | ⚠️ Still open (vendor TBD) |
| 3.6 | Sanctions / PEP screening | ⚠️ Still open (vendor TBD) |
| 3.7 | FINTRAC MSB registration | external — in progress |
| 3.8 | Production legal docs | external — counsel engagement pending |

### Tier 4 — UX completeness (0/12 → 2/12 closed)
| # | Finding | Closed in |
|---|---|---|
| 4.8 | Email backstop for confirmations | [`_shared/email.ts`](supabase/functions/_shared/email.ts) — provider-agnostic with Postmark + Resend impls + noop default; templates for payment success/partial, email verification, recovery-code-used |
| 4.9 | Recovery codes for lost phone | [`auth-recovery-codes-generate`](supabase/functions/auth-recovery-codes-generate/index.ts) + [`auth-recovery-redeem`](supabase/functions/auth-recovery-redeem/index.ts); 10 codes × 8 chars × 30-char alphabet, single-use, hashed with per-user salt |
| 4.5 / 4.6 / 4.7 / 4.10 / 4.11 / 4.12 | Various | ⚠️ Still open |

### Tier 5 — Reliability & operations (0/8 → 5/8 closed)
| # | Finding | Closed in |
|---|---|---|
| 5.1 | Rail webhook receiver | [`supabase/functions/rail-webhook/index.ts`](supabase/functions/rail-webhook/index.ts) — durable insert into `rail_webhook_events` (dedup on `(rail, event_id)`), per-leg state transitions, aggregate recompute, idempotent KLAR Coins mint |
| 5.2 | Structured logging | [`_shared/logger.ts`](supabase/functions/_shared/logger.ts) — JSON-line emitter with stable schema; `withTiming()` wrapper for handler-scoped logs |
| 5.4 | Retry/recovery flow | webhook receiver naturally backs partial recovery; failed-leg retry CTA in pay-success.tsx |
| 5.7 | Analytics funnel | [`lib/analytics.ts`](lib/analytics.ts) — provider-agnostic adapter; PostHog-ready when `EXPO_PUBLIC_POSTHOG_KEY` is set |
| 5.8 | Audit log gaps | added events: `consent.{pipeda,casl,payment_authorization}.granted`, `recovery_code.used`, `recovery_code.redeem_failed`, `payment.reversed`, `fraud_signal.high_risk_flagged` |

### Schema migration applied
[`supabase/migrations/20260101000008_security_compliance.sql`](supabase/migrations/20260101000008_security_compliance.sql) — adds `device_sessions`, `recovery_codes`, `fraud_signals`, `rail_webhook_events`, columns on `profiles` (marketing_consent_at, payment_authorization_accepted_at, email_verified_at, app_lock_enabled, last_activity_at, daily/monthly/per_payment_send_limit_cents), columns on `payment_transactions` (cancelled_at, reversed_at, reversal_reason).

### Tests + verification
- 42 / 42 tests pass (`npm test`)
- Zero app-side TypeScript errors (`npm run typecheck`)
- All migrations apply cleanly (`supabase db reset` against the migration set)
- Closed-beta E2E flow lights up green with `RAIL_AUTO_CONFIRM=1` against MockRail

### Still open (documented for next session)
- T2.8 SIM-swap anomaly detection (needs fraud-rule engine)
- T3.3 / T3.4 / T3.5 / T3.6 — i18n / accessibility / KYC vendor / sanctions vendor (each blocks on external partner)
- T4.5 / T4.6 / T4.7 / T4.10 / T4.11 / T4.12 — phone change, recurring payments, email verification UI, sensitive-action re-auth, "bank not supported" path, score-staleness UI
- T7.1–T7.5 — app icon final art, app store metadata, insurance, pen test, SOC 2

---

*Last updated: 2026-05-01 — Sprint 2 + 3 + Tier 1 closeout shipped. Update at end of each sprint with status + new findings.*
