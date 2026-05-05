# KLAR — Scale Readiness Plan (50,000 users)

Companion to [`PROD_READINESS.md`](PROD_READINESS.md). This document is opinionated
about *what changes* when the target shifts from MVP to 50k real users, and
maps every scale risk to a concrete fix with file paths.

---

## What 50k users actually means

| Metric | Year-1 estimate | Engineering implication |
|---|---|---|
| Connected cards | 50k × 2.7 ≈ **135k** | RLS scans must be index-bound |
| Payment transactions / month | 50k × 2 ≈ **100k** | Idempotency must be concurrency-safe |
| Peak payments / hour | ~700–1400 (statement-due bunching) | Edge functions OK; DB needs pooling |
| App-open dashboard reads / day | 50k × 5 = **250k** | Hot path must be cached |
| Bank-data syncs / day (Flinks) | ~50k | Background polling, not on-open |
| Equifax score refreshes / month | 50k | Batch overnight, don't fan out at 8am |
| Push notifications / day | ~200k | Use Expo / Firebase, not edge functions |
| `velocoins_ledger` row count after 1 yr | 50k × 60 = **3M** | Balance must be denormalized |
| `audit_log` row count after 1 yr | 50k × 600 = **30M** | Index by `(user_id, action, created_at)` |

This is **product-market-fit volume** for a Canadian fintech. CRED at this scale
runs on a properly observed, properly-pooled stack. Ours has to as well.

---

## The architectural snapshot

### What holds at 50k ✅

- **Supabase Edge Functions runtime** — handles 100s req/sec per endpoint easily
- **Postgres on Supabase Pro** ($25-100/mo at 50k users) — the right database
- **Auth via Supabase JWT** — OTP flow, RLS, session refresh all scale fine
- **React Native + Expo** — frontend is fine, mostly tuning bundle size
- **Idempotency-key generation** — now crypto-safe, 16 bytes, statistically zero collision risk (verified by [`__tests__/idempotency.test.ts`](__tests__/idempotency.test.ts))

### What breaks or needs rework at 50k ❌

| Problem | File | Severity | Fix in |
|---|---|---|---|
| `payment-init` doesn't use the dedicated `idempotency_keys` table — concurrent same-key requests both insert | [`supabase/functions/payment-init/index.ts`](supabase/functions/payment-init/index.ts) | 🔴 Financial | Next turn |
| `velocoins_balance` recomputed via `SUM(velocoins_ledger)` on every dashboard load | [`supabase/migrations/20260101000000_init.sql`](supabase/migrations/20260101000000_init.sql) line 335 | 🔴 DB saturation | Next turn |
| No VoPay webhook receiver — payments marked "sent" optimistically | (missing) | 🔴 Reconciliation | Next turn |
| No structured logging beyond Supabase function-log stdout (5M lines/day at 50k) | (missing) | 🔴 Operability | Next turn |
| Rate limits exist for OTP but not for `payment-init`, `redeem-velocoins`, `flinks-ingest` | [`supabase/functions/_shared/rate-limit.ts`](supabase/functions/_shared/rate-limit.ts) | 🟠 Abuse | Next turn |
| `payment_allocations` has no `user_id` denormalised — RLS uses subquery EXISTS check | [`supabase/migrations/20260101000004_pay_and_transactions.sql`](supabase/migrations/20260101000004_pay_and_transactions.sql) line 49 | 🟠 RLS perf | Next turn |
| Missing indexes: `payment_allocations(card_id)`, `audit_log(user_id, action, created_at)` | (migrations) | 🟠 Slow queries | Next turn |
| Flinks nightly refresh function exists but no `pg_cron` schedule | [`supabase/migrations/20260101000005_retention_crons.sql`](supabase/migrations/20260101000005_retention_crons.sql) | 🟡 Stale data | Next turn |
| No background queue for Equifax / batch tasks | (missing) | 🟡 Future | Phase 3 |
| `react-query` `staleTime` is 60s on the dashboard — at 50k users, that's 3k DB hits/sec at noon | [`data/useHomeDashboard.ts`](data/useHomeDashboard.ts) line 23 | 🟠 DB saturation | Next turn |

### What's already done ✅

| Fix | Where |
|---|---|
| Crypto-safe idempotency keys | [`lib/api-client.ts`](lib/api-client.ts) — `randomHex(16)` |
| Hamilton-method allocation, never overspends, never exceeds balance | [`data/dashboardViewModel.ts`](data/dashboardViewModel.ts) — `computeAllocation()` |
| Test coverage for idempotency + smart split (10k stress samples) | [`__tests__/`](__tests__/) |
| Jest infrastructure with coverage thresholds | [`package.json`](package.json) jest block |
| Error boundary at app root | [`components/ErrorBoundary.tsx`](components/ErrorBoundary.tsx) |
| OTP rate-limit lockout UI | [`app/(auth)/otp.tsx`](app/(auth)/otp.tsx) |
| iOS Privacy Manifest | [`PrivacyInfo.xcprivacy`](PrivacyInfo.xcprivacy) |
| Sentry static import + PII scrub | [`lib/sentry.ts`](lib/sentry.ts) |

---

## The phased rollout

### Phase 0 — beta closed (≤ 500 users) · ship-blockers only

What we have now is fine for closed beta. Open invites cautiously, watch error rates.

**Must complete before phase 0 starts:**
- [ ] PIPEDA consent in onboarding
- [ ] Production legal docs (counsel-reviewed)
- [ ] FINTRAC MSB registration filed
- [ ] At least one Flinks live integration end-to-end
- [ ] Sentry DSN wired and capturing real errors

### Phase 1 — open beta (500 → 5k users) · scale primitives

**Scale fixes that ship in next 2 sprints:**

1. **Server-side idempotency hardening** — refactor `payment-init` to use the `idempotency_keys` table with `INSERT ... ON CONFLICT DO NOTHING RETURNING *` pattern. Cache response body in the table for replay. ~4 hrs.

2. **Denormalise `velocoins_balance`** — add column to `profiles`, populate from existing ledger via one-time migration, maintain via `AFTER INSERT` trigger on `velocoins_ledger`. Replace the `SUM(...)` in the home RPC with a direct column read. ~2 hrs.

3. **Add critical indexes** — single migration:
   - `payment_allocations(card_id)`
   - `payment_allocations(user_id, created_at desc)` after denormalising `user_id`
   - `audit_log(user_id, action, created_at desc)`
   - `idempotency_keys(scope, key)` if not already present
   ~1 hr.

4. **VoPay webhook receiver** — `supabase/functions/vopay-webhook/index.ts` with signature verification, idempotent insert into `vopay_webhook_events` table, async processor that updates `payment_allocations.status`. ~6 hrs.

5. **Per-endpoint rate limits** — extend `rate-limit.ts` with rules for `payment-init` (10/min/user), `redeem-velocoins` (5/min/user), `flinks-ingest` (3/min/user). ~2 hrs.

6. **Bump dashboard `staleTime` to 300s** — single line, but cuts DB load 5x. Add explicit `refetch()` button if user wants fresh data. ~30 min.

7. **Wire Axiom for structured logs** — Supabase has a Logflare integration (Axiom equivalent). 1 line of config + a `logger.ts` shim that emits structured JSON. ~1 hr.

8. **Run `npm install` + first test pass in CI** — GitHub Actions YAML running `npm test`, `npm run typecheck` on every PR. Block merges on failure. ~30 min.

**Total scope: ~17 hrs, two work-days for one engineer.**

### Phase 2 — scaling beta (5k → 20k users) · operate

**Operability fixes:**

1. **Background queue (Inngest or Trigger.dev)** for:
   - Equifax score refresh batches
   - Account-data export (currently hits 30s edge function timeout)
   - Hard-delete sweeper (already on `pg_cron`, OK)
   - Flinks nightly refresh (currently no schedule)
   ~1 day to wire.

2. **APM with span tracing** — wrap every edge-function handler in OpenTelemetry spans, send to Axiom or Datadog. Tag spans with `user_id`, `request_id`, `idempotency_key`. ~1 day.

3. **Status page (BetterStack or Statuspage)** — synthetic checks against critical endpoints, public uptime page. ~3 hrs.

4. **Admin dashboard** — internal-only Next.js app on the existing landing repo, RLS-bypassed via service role. Search users, see payment audit trail, manually unlock locked-out accounts. ~3 days.

5. **Pen test** — engage a Canadian fintech-friendly firm (BinarySolo, Bishop Fox, NCC Group). $10–20k. **8-week scheduling lead time, book early.**

### Phase 3 — full launch (20k → 50k+ users) · harden

**Hardening for full public launch:**

1. **Postgres connection pooling** — switch from Supabase's transaction-mode pooler to session-mode for long-lived RLS contexts where needed. Configure Supavisor pool size relative to instance.

2. **Read replicas for analytics** — long-form queries (admin dashboard, internal reporting) hit a read replica, not primary.

3. **Partition `audit_log` and `velocoins_ledger`** by month — Postgres native partitioning. Old partitions can be moved to cold storage. Critical when these tables exceed ~10M rows.

4. **SOC 2 Type 1 audit** — Drata or Vanta as compliance platform, ~$30-50k for Type 1, $60-100k for Type 2. Required for enterprise/B2B partnerships, increasingly required by Canadian banks for any fintech connection.

5. **Multi-region read replica (Toronto + Montreal)** — only when latency to the Quebec market becomes a real complaint. Not before.

---

## Cost trajectory

| Component | Phase 0 (closed beta) | Phase 1 (open beta) | Phase 2 (scaling) | Phase 3 (full launch) |
|---|---|---|---|---|
| Supabase | $0 (free) | $25 (Pro) | $100-300 | $400-1500 |
| Sentry | $0 (free tier) | $26 | $80 | $200 |
| Inngest / Trigger.dev | — | — | $20-100 | $100-400 |
| Axiom / Logflare | $0 | $25 | $100 | $300 |
| Status page | $0 | $20 | $20 | $50 |
| Pen test (one-time) | — | — | $10-20k | — |
| SOC 2 (one-time + annual) | — | — | — | $30-100k |
| **Monthly run-rate** | **$0** | **~$100** | **~$400** | **~$1500-2500** |

For 50k users at ~$1500/mo infra cost, that's **$0.03/user/month** in infrastructure
— extremely healthy unit economics. The expensive line items (pen test, SOC 2)
are one-time/annual, not per-user, so they amortize favourably.

---

## What testing looks like at 50k scale

We added the foundation today. The full target:

| Coverage area | What we have today | Phase 1 target | Phase 3 target |
|---|---|---|---|
| Idempotency & key generation | ✅ 100% | ✅ 100% | ✅ 100% |
| Smart Split allocation | ✅ 100% (10k property samples) | ✅ 100% | ✅ 100% |
| Payment init / execute flow | ❌ 0% | 80% | 95% |
| Auth / OTP state machine | ❌ 0% | 90% | 95% |
| Edge function input validation | ❌ 0% | 50% | 80% |
| Dashboard RPC / view models | ❌ 0% | 70% | 90% |
| UI snapshot tests | ❌ 0% | 50% | 70% |
| E2E (Detox or Maestro) | ❌ 0% | 1 happy path | 5 critical journeys |
| Load tests (k6 against staging) | ❌ 0% | smoke | full peak simulation |

Run these:
```powershell
npm install --legacy-peer-deps   # picks up jest + jest-expo + RTL
npm run typecheck                # zero app-side errors
npm test                         # runs idempotency + smart-split suites
npm run test:ci                  # adds coverage report + 60/70 thresholds
```

---

## The single most important architectural rule for a Canadian fintech at 50k users

> **Never trust an asynchronous payment to land. Reconcile every leg.**

Every payment that leaves KLAR's API and goes to VoPay or Flinks could:
- Arrive at the bank later
- Be delayed by ACH cutoff
- Fail silently and never reconcile
- Succeed but never send a webhook
- Send a webhook but to a function that crashed before persisting it

The architecture that survives at 50k users:

1. **Source of truth is the database, not the API response.** A payment is "in flight" until VoPay confirms via webhook. Never tell the user "paid" until the webhook lands.

2. **Reconciliation runs nightly.** A `pg_cron` job hits VoPay's GET /transactions endpoint for the last 24h, compares against `payment_allocations.status`. Any mismatch goes to a manual-review queue.

3. **Every state transition is in `audit_log`.** No exceptions. If you can't trace what happened to a payment, you can't fix it when a user calls support angry.

4. **Idempotency is server-enforced.** Client-side keys are best-effort. The `idempotency_keys` table is the contract. Replays return the original response, not a duplicate.

The current code does (1) partially, doesn't do (2), does (3) inconsistently, and gets (4) wrong (uses unique constraint on `payment_transactions` instead of dedicated table). Phase 1 fixes all four.

---

*Last updated: 2026-05-01 — first scale-readiness pass. Update at the end of each phase.*
