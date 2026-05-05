# KLAR — Production Readiness Checklist

Comprehensive checklist for shipping a Canadian consumer fintech app. Items
already fixed in code are marked ✅ inline. Items requiring outside action
(legal, vendor, app-store) are marked 📋. Track progress against this doc.

---

## P0 — Blocks ship

### Code-level

- [x] **Crypto-safe idempotency keys** — payment double-charge protection.
      Fixed: [`lib/api-client.ts`](lib/api-client.ts) — `randomHex(16)` via `crypto.getRandomValues`.
- [x] **Error Boundary at app root** — crashes show recoverable UI, not white screen.
      Fixed: [`components/ErrorBoundary.tsx`](components/ErrorBoundary.tsx) wired in [`app/_layout.tsx`](app/_layout.tsx).
- [x] **OTP lockout UI** — handles 423 from rate-limit edge function, shows 15-min countdown, blocks input.
      Fixed: [`app/(auth)/otp.tsx`](app/(auth)/otp.tsx).
- [x] **iOS Privacy Manifest** — required for App Store submission.
      Fixed: [`PrivacyInfo.xcprivacy`](PrivacyInfo.xcprivacy) at project root. Move to `ios/{bundle}/PrivacyInfo.xcprivacy` after `expo prebuild`.
- [ ] **PIPEDA consent capture in onboarding** — explicit checkbox before phone collection. Server captures `pipeda_consent_at` timestamp.
      Action: add consent screen between welcome and phone, gated checkbox below CTA.
- [ ] **Production legal docs** — `app/legal/privacy.tsx` + `app/legal/terms.tsx` are still drafts.
      Action: 📋 engage Canadian privacy counsel (PrivacyCounsel.ca, McInnes Cooper, Borden Ladner Gervais). Budget: $3-8k for full PIPEDA + Quebec Law 25 + FINTRAC compliance review. Remove "DRAFT" warning before submission.
- [ ] **Account deletion path complete (App Store requirement)** — verify Settings shows account deletion option per Apple guideline 5.1.1(v). Already exists per audit; confirm it's reachable + tested.

### Operational / regulatory

- [ ] **FINTRAC MSB registration** — required before production payments. ~6-8 weeks once submitted.
      Action: 📋 file at https://fintrac-canafe.canada.ca/msb-esm/Intro-eng — Money Services Business registration.
- [ ] **Privacy & Terms posted on klar.cards/privacy and /terms** — match what's shown in-app.
      Status: web pages exist but reflect drafts. Same legal review covers both.
- [ ] **Vendor agreements signed** — Flinks (Connect + Pay) and/or VoPay (payments).
      Status: sandbox applied for both. Follow up.
- [ ] **Privacy Policy URL in App Store Connect + Google Play Console** — both stores require this at submission.
- [ ] **Insurance** — fintech E&O + cyber liability coverage, ~$3-15k/yr depending on coverage.
      Action: 📋 quote with Marsh, Aon, or Foxquilt (Canadian fintech-friendly).

---

## P1 — Ship-week-1 fixes

### Auth & security

- [ ] **Sentry installed + DSN configured** — `npx expo install @sentry/react-native`, set `EXPO_PUBLIC_SENTRY_DSN` in EAS env. Static import in [`lib/sentry.ts`](lib/sentry.ts) once installed.
- [ ] **Phone change/reset flow** — currently no way to update phone after signup; user is locked to original number.
      Action: add `/settings/phone-change` with re-verification of new number.
- [ ] **Account deletion undo** — within 30-day grace window before hard-delete.
      Action: add `account-restore` edge function + Settings → "Cancel deletion" CTA when `deletion_requested_at` is set.
- [ ] **Notification opt-in disclosure** — show one-time disclosure before requesting push permission.
- [ ] **Session timeout / re-auth before payment** — require biometric or PIN within last N minutes for payments above threshold.

### Performance

- [ ] **Cached KLAR Coins balance** — denormalized to `profiles.coins_balance` column, updated on ledger writes via DB trigger. Today's `SUM(velocoins_ledger)` doesn't scale.
- [ ] **Streaming data export** — 30s edge function timeout fails large exports. Move to async job queue + email link.

### Build & release

- [x] **`eas.json` with dev / preview / production profiles** — fixed. Replace `REPLACE_WITH_*` with real Apple Team ID + ASC App ID before first submission.
- [ ] **App icon + splash screen final assets** — review `assets/` for placeholder graphics.
- [ ] **App Store + Play Store metadata** — screenshots, descriptions, keywords, age rating, content rating.
- [ ] **Required permission usage strings** — `app.json` `infoPlist` and `android.permissions` aligned with what we actually use (no extras).
- [ ] **EAS Update channel pinning** — `expo-updates` configured per channel (staging/prod don't share).

### Compliance

- [ ] **Cookie / tracking disclosure** — for the marketing site (not app), if you use any analytics that drops cookies.
- [ ] **Quebec Law 25 — French-language privacy policy** — required for any French-speaking Quebec users. Translate finalized policy.
- [ ] **Audit log of payment authorisations** — append-only `payment_consents` table linking user_id, timestamp, allocation, idempotency key. Already partial; verify fully wired.

---

## P2 — Polish before paid traffic

### UX

- [ ] **Empty states everywhere** — first-time experience: "no cards yet → connect bank", "no transactions yet", "$0 coins → make first payment".
- [ ] **Loading skeletons** — replace spinners with content-shaped skeletons on dashboard, store, insights.
- [ ] **Error states for every API call** — generic "something went wrong" → specific recovery actions.
- [ ] **Offline mode** — React Query persistence (IndexedDB / MMKV); show stale-while-revalidate.
- [ ] **Image optimization** — bank logos, partner logos, icons → WebP, max 100KB each, lazy-load below fold.
- [ ] **Accessibility audit** — VoiceOver (iOS), TalkBack (Android), tap targets ≥ 44pt, contrast ratios ≥ 4.5:1.
- [ ] **iPad / large-screen layouts** — verify no broken layouts at 768px+.

### Engineering hygiene

- [ ] **Test suite (Jest + RTL)** — minimum: auth flow, payment idempotency, Smart Split allocation, OTP verify.
- [ ] **CI on every PR** — lint + typecheck + tests via GitHub Actions or EAS Workflows.
- [ ] **Crash-free session monitoring** — Sentry Releases + Performance, target ≥ 99.5% crash-free.
- [ ] **Analytics funnel** — PostHog (Canadian-friendly, self-hostable). Track: install → onboard step 1-N → first connection → first payment → first redemption. Identify drop-off cliffs.
- [ ] **Feature flags** — GrowthBook or PostHog flags for staged rollout of new features (Pay All, Score, Insights).

### Operational readiness

- [ ] **Status page** — status.klar.cards via BetterStack or Statuspage. Linked from Settings → Help.
- [ ] **Customer support inbox** — `hello@klar.cards`, `support@`, `security@`, `privacy@`, `legal@` all monitored. Help Scout / Front for triage.
- [ ] **Incident response runbook** — what to do when payments fail, when Flinks goes down, when a security report comes in. Document in private repo.
- [ ] **On-call rotation** — even if it's just one person, define escalation paths.

---

## App Store / Play Store submission readiness

### iOS

- [ ] App Store Connect record created + bundle identifier registered
- [ ] Apple Developer Program enrollment ($99/yr) — confirm KLAR Inc. is the legal owner, not an individual
- [ ] App Privacy survey completed in App Store Connect (matches PrivacyInfo.xcprivacy)
- [ ] App Tracking Transparency NOT applicable (we don't track), but explicit declaration in metadata
- [ ] Age rating: 4+ (financial app with no objectionable content)
- [ ] App review screencast prepared (TestFlight build → reviewer can complete onboarding without a real bank)
- [ ] Demo account credentials provided to App Review (test phone + bypass for sandbox)
- [ ] Export compliance: declare HTTPS-only, standard encryption (TLS) — non-exempt is the default for financial apps
- [ ] Content rights: confirm we own all assets (photos, fonts via license, icons)

### Android

- [ ] Google Play Console developer account ($25 one-time) — registered to KLAR Inc.
- [ ] Data Safety form completed (matches PrivacyInfo.xcprivacy categories)
- [ ] Target API level meets Play Store minimum (currently API 34+)
- [ ] App Signing by Google Play enabled
- [ ] Sensitive permissions justified (no SMS read, no contacts unless you explicitly use them)
- [ ] Internal testing track populated, then closed → open testing → production rollout

---

## Security & compliance baseline (continuous)

### Code & infrastructure

- [ ] **Supabase RLS audit** — every table has policies enforcing `auth.uid() = user_id`. Run `supabase test db` against critical tables.
- [ ] **Edge function input validation** — every function validates body schema (zod), checks auth, rate-limits sensitive ops.
- [ ] **No secrets in client code** — verify `.env` files are gitignored, only `EXPO_PUBLIC_*` keys ship to client (these are public by design — anon key, sentry DSN).
- [ ] **Dependency vulnerability scan** — `npm audit` clean, Dependabot or Renovate enabled for ongoing.
- [ ] **TLS only** — no plaintext HTTP anywhere. Verify Supabase client + Flinks SDK enforce HTTPS.
- [ ] **Token rotation strategy** — bank access tokens rotate via Flinks; Supabase JWTs refresh automatically.

### Data handling

- [ ] **Encryption at rest** — Supabase default is on; for sensitive columns, layer pgsodium or column-level encryption.
- [ ] **Backup strategy** — Supabase point-in-time recovery enabled, retention ≥ 7 days. Test restore once before launch.
- [ ] **PII minimization** — only collect what FINTRAC + product needs. Audit every collected field annually.
- [ ] **Data retention policy** — define how long logs / transactions / closed-account data is kept. Document.
- [ ] **Subprocessor list public** — list Supabase, Flinks, Sentry, Twilio (or whatever sends OTPs), Apple/Google. Update when adding any.

### Penetration / threat modelling

- [ ] **Pen test before public launch** — ~$10-20k for a full report. Defensible in any breach scenario.
- [ ] **Threat model doc** — list assets, attack vectors, mitigations. Living doc.
- [ ] **Vulnerability disclosure program** — `security@klar.cards` published, response SLA documented (already on `/security` landing page).
- [ ] **SOC 2 Type I audit** — Q4 2026 target. Not required for launch but unblocks enterprise / partnership conversations.

---

## Pre-launch beta gates

Before sending invites to first 100 beta users:

- [ ] Privacy + Terms approved by counsel (P0 above)
- [ ] FINTRAC registration confirmed acknowledged (registration in progress is acceptable; production payments must wait for full registration)
- [ ] Flinks and/or VoPay sandbox keys working end-to-end
- [ ] One full happy-path test: signup → KYC → connect 2 cards → make a payment → see success → check coin balance
- [ ] One full unhappy-path test: payment fails mid-flight → user gets clear error → retry succeeds (idempotency works)
- [ ] Crash-free rate ≥ 99% on internal builds for 7 days
- [ ] Settings → Account deletion works, account is gone within 30 days
- [ ] Settings → Data export delivers a complete JSON bundle
- [ ] Push notifications opt-in works without a permission denial loop
- [ ] App boots offline, shows graceful "no connection" state

Before opening to public waitlist:
- [ ] All P0 items checked
- [ ] All ship-week-1 P1 items checked
- [ ] 100 beta users have used app for 14+ days without P0 incident
- [ ] Customer support inbox responding within 24h
- [ ] Status page live
- [ ] Insurance bound

---

## Maintenance cadence post-launch

- **Weekly:** Sentry triage, Play Store / App Store review of new reviews + ratings
- **Monthly:** dependency updates, RLS policy review, retention metric review
- **Quarterly:** privacy policy review, threat model update, incident response drill
- **Annually:** pen test, SOC 2 surveillance, external compliance audit

---

*Last updated: 2026-05-01*
