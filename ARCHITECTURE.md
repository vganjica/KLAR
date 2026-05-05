# KLAR — Backend Architecture

> Goal: a fintech architecture defensible against a security review by a Big Six bank's risk team. Every choice below has a "why" rooted in **least privilege, auditability, abuse resistance, idempotency, and PII minimisation**.

## 1. Layering (BFF pattern)

```
┌────────────────────────────────────────────────────┐
│  React Native app                                   │
│   screens → hooks (TanStack Query) → lib/api.ts     │
│                                  │                   │
│                                  ▼                   │
│                        lib/api-client.ts            │
│                        (timeout, retry, idemp,      │
│                         X-Request-Id, typed errors) │
└──────────────────────┬─────────────────────────────┘
                       │ HTTPS + Bearer JWT
                       │ Idempotency-Key, X-Request-Id
                       ▼
┌────────────────────────────────────────────────────┐
│  Supabase Edge Functions (Deno) — the BFF           │
│   _shared/{cors, errors, rate-limit, audit}         │
│   auth-otp-send, auth-otp-verify,                   │
│   smart-split-calculate, payment-execute,           │
│   flinks-*, redeem-velocoins, revenuecat-webhook    │
└──────────────────────┬─────────────────────────────┘
                       │ service-role JWT (server-only)
                       ▼
┌────────────────────────────────────────────────────┐
│  Postgres (ca-central-1) — RLS-only for clients     │
│   profiles, credit_cards, bank_accounts,            │
│   payment_transactions, velocoins_ledger (append-   │
│   only), audit_log, auth_attempts, idempotency_keys │
│                                                     │
│   RPC: get_home_dashboard()  ← atomic snapshot      │
└─────────────────────────────────────────────────────┘
                       │
                       ▼
              Twilio · Flinks · VoPay · RevenueCat
```

**Rule the client follows:** mutations and sensitive auth go through edge functions via `callFn()`. Reads use `supabase.from(...)` only when an RLS owner-policy is sufficient. Money- and identity-changing operations never originate on the device.

## 2. Auth (OTP) — what changed

**Before:** `supabase.auth.signInWithOtp` and `verifyOtp` called from the client. Anyone with the anon key could enumerate phone numbers, brute-force codes, and fan out SMS until Twilio's bill was the only limit.

**Now:**

| Concern | Mechanism |
|---|---|
| Rate limit (send) | sliding window: **1 / min / phone**, **3 / hr / phone**, **10 / hr / IP** |
| Rate limit (verify) | **5 fails / 15 min / phone → 423 Locked** |
| Phone validation | strict E.164 NANP regex (`+1[2-9]\d{9}$`) |
| Enumeration | identical generic responses for valid/invalid phones |
| Audit trail | every attempt → `auth_attempts`; success/fail → `audit_log` |
| Code lifecycle | Supabase Auth (Twilio) — 60s TTL, single-use |
| PII | phones never logged; we store `sha256(phone)` in `auth_attempts` |
| Correlation | `X-Request-Id` flows client → function → log → audit row |

Files: [auth-otp-send](supabase/functions/auth-otp-send/index.ts), [auth-otp-verify](supabase/functions/auth-otp-verify/index.ts), [_shared/rate-limit.ts](supabase/functions/_shared/rate-limit.ts), [migration](supabase/migrations/20260101000001_auth_attempts.sql).

## 3. Idempotency

Every state-changing edge function reads an `Idempotency-Key` header and stores `{key, user_id, request_hash, response, status_code}` in `idempotency_keys`. Replay of the same key with the same body returns the cached response; replay with a different body returns `409 idempotency_mismatch`. This is what prevents a double-charge if the network blips during `payment-execute`.

The client-side `callFn({ mutating: true })` auto-generates a key, but payment flows pass an explicit one tied to the payment intent so user retries collapse onto a single transaction.

## 4. Error taxonomy

Stable, code-based errors so the UI can render correctly without parsing English. Both server and client share the same set:

```
invalid_input  rate_limited  locked_out  unauthorized  forbidden
not_found      conflict      idempotency_mismatch
upstream_error internal_error network_error timeout
```

`userMessage(err)` in [lib/api-client.ts](lib/api-client.ts) is the only place we translate to UI strings.

## 5. Database posture

- **RLS on every table.** No exceptions. `audit_log` and `velocoins_ledger` are read-only for owners; only the service role (edge functions) writes.
- **`velocoins_ledger` is append-only**, enforced by a trigger that raises on UPDATE/DELETE. Money-equivalent ledgers never get rewritten.
- **`auth_attempts` and `idempotency_keys` have no client policies** at all — service role only. RLS denies by default.
- **`get_home_dashboard` RPC** runs `security definer`, asserts `auth.uid() = p_user_id`, and returns one atomic JSON snapshot — no thundering herd of REST calls on app open.
- **PIPEDA:** project lives in `ca-central-1`; consent timestamp on every `profiles` row.

## 6. Observability

- **Structured logs** (`level`, `request_id`, `ts`, fields) emitted by edge functions — pipe to Logtail/Datadog later without code changes.
- **Audit trail** for every state-changing action with `actor`, `action`, `target_*`, `ip_addr`, `user_agent` — the table a regulator reads first.
- **Request-Id correlation** end to end. Add Sentry in the app and pass the same id as a tag.

## 7. What's still TODO before prod

1. **Apply both migrations** (`20260101000000_init.sql`, `20260101000001_auth_attempts.sql`) to the live Supabase project.
2. **Twilio config** — already done per your message. Verify the messaging service SID is set in Supabase Auth and the sender shows as KLAR.
3. **Set `VELO_ALLOWED_ORIGINS`** as an edge-function env var to lock CORS in production. For Expo dev: leave default (`*`).
4. **Deploy edge functions:** `supabase functions deploy auth-otp-send auth-otp-verify --no-verify-jwt` (these endpoints are intentionally public — they're the entry to auth).
5. **Set `.env`:** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
6. **Sentry init** in `app/_layout.tsx` with `tracesSampleRate: 0.2` and DSN from env.
7. **Idempotency cleanup cron:** a daily `delete from idempotency_keys where created_at < now() - interval '24 hours'`.
8. **Move other domains onto the same pattern:** wrap Flinks/payment/redemption flows in edge functions with idempotency + audit. Folders already exist; the contract above is the template.

## 8. Files in this change

```
supabase/migrations/20260101000001_auth_attempts.sql      (new)
supabase/functions/_shared/cors.ts                        (new)
supabase/functions/_shared/errors.ts                      (new)
supabase/functions/_shared/rate-limit.ts                  (new)
supabase/functions/_shared/audit.ts                       (new)
supabase/functions/auth-otp-send/index.ts                 (new)
supabase/functions/auth-otp-verify/index.ts               (new)
lib/api-client.ts                                         (new)
lib/api.ts                                                (rewritten — schema + edge-fn wiring)
lib/supabase.ts                                           (types reconciled to migration)
stores/authStore.ts                                       (profiles table, Profile type)
app/(auth)/phone.tsx                                      (userMessage error)
app/(auth)/otp.tsx                                        (userMessage error)
```
