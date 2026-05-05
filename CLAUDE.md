# KLAR — Claude project instructions

> Loaded into every Claude session in this repo. Keep it tight.

## Standing rule

**One mistake costs millions, investors walk away.** Before destructive operations (DB migrations, force pushes, deletes, schema renames), confirm with the user. Trust but verify your own work — re-read diffs before declaring done.

## Brand

- Product name is **KLAR**. Never "VELO", never "Velo".
- Reward currency is **KLAR Coins** (display) / `KC` (short form). Never "VeloCoins".
- **No "KLAR Pro" tier exists** — copy must not promise it. Free during beta; founding members invited first.
- The flagship feature is **Pay All Together** (or "Pay Together"). It's *one mechanic, three modes*: full / custom / insufficient.
- **Pay-In-Full is the encouraged default.** Smart Split is the safety net for low-funds scenarios — never positioned as the primary mode.
- **FINTRAC** status is "registration in progress" everywhere. Never "FINTRAC-registered" until clearance lands.

## Money math

- **Cents as integers** for all amounts in money flow (`payment-init`, `derivePaymentMode`, fee calc). Never multiply user-entered dollars by floats.
- Use `computeFeeCents()` from `constants/payments.ts`. Don't reinvent.
- Display fee = `effectiveAmount × fee_bps`, NOT `userIntent × fee_bps`. Insufficient mode users were paying $12 fee on $0 movement before this fix.
- Reference number format: `KLAR-YYYY-MM-XXXXXX`, generator at `supabase/functions/_shared/reference.ts` (30-char alphabet, no `0/O/1/I/L`).

## Architecture invariants

- **Payment rail is vendor-agnostic.** All movement goes through `PaymentRail` interface (`supabase/functions/_shared/paymentRail.ts`). MockRail is the default; VoPay/Trolley/Berkeley swap is a one-file change. Never hardcode vendor names in business logic.
- **Server recomputes payment mode** in `payment-init` and rejects 422 on client/server drift. Don't trust the client.
- **Idempotency** is via dedicated `idempotency_keys` table with `INSERT…ON CONFLICT DO NOTHING`. Don't add new idempotency-by-unique-constraint-on-row patterns.
- **Per-leg state machine:** `pending → submitted → confirmed | failed | timeout`. **Aggregate** = `processing | partial | completed | failed`. UI reads aggregate first; never shows "N cards paid" when aggregate ≠ `completed`.
- **Region: `ca-central-1`** (Toronto). All data stays in Canada — PIPEDA + Quebec Law 25 compliance.

## Legacy DB / route names — do NOT rename without migration

- DB tables/columns: `velocoins_ledger`, `velocoins_balance`, etc. — internal only, schema rename = data migration. Leave alone.
- Edge function folder: `supabase/functions/redeem-velocoins/` — folder name = deployed route URL. Renaming breaks every client call. Leave alone.
- Component file: `components/ui/VeloCoinsPill.tsx` — exports `KlarCoinsPill` (already renamed); the file path is internal.

## Package installation — always use `npx expo install`

For Expo SDK projects, **never** use `npm install <expo-or-rn-package>` directly.
Use `npx expo install <package>` so the SDK-compatible version is picked from
Expo's compatibility matrix. Installing the wrong version (e.g. an SDK-55
package into an SDK-54 project) produces obscure runtime errors like
`getDevServer is not a function (it is Object)` because the package's
internal version checker can't resolve a symbol that doesn't exist in the
older RN runtime. Symptom: app crashes on Expo Go boot. Fix: downgrade to
the SDK-matched version.

This applies to: `expo-*`, `react-native-*`, plus anything Expo lists in its
versions.json.

## Verification gates before saying "done"

1. `npm test` passes (currently 42/42)
2. `npx tsc --noEmit` zero app-side errors (Deno errors in `supabase/functions/**` are expected)
3. If touching pay flow: confirm `derivePaymentMode` tests still green
4. If touching brand-visible strings: grep for `Velo|VELO` to confirm no regressions

## Reference docs (read in this order on a fresh session)

1. `PRODUCT_AUDIT.md` — 62 findings, current closure status by tier
2. `PROD_READINESS.md` — App Store launch checklist
3. `SCALE_READINESS.md` — 50k-user architecture plan
4. `HANDOFF.md` — orientation + current sprint state

## Tone

- User is the founder. Frame technical recommendations as a co-founder with skin in the game, not a vendor.
- Push back honestly when something is wrong. Don't sycophant.
- Don't half-ship for a number bump. T7.3/7.4/7.5 require real contracts; refusing to mark them closed is correct.
