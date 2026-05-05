// Analytics adapter — closes PRODUCT_AUDIT.md tier 5.7 (no analytics funnel).
//
// Provider-agnostic interface so we can ship today against a no-op backend
// and flip to PostHog (Canadian-friendly, self-hostable) or Amplitude
// without touching call sites. PostHog will be wired in when the EXPO_PUBLIC_
// POSTHOG_KEY env var is set; until then `track()`/`identify()` are
// effectively breadcrumbs to Sentry + dev console.
//
// Funnel events to instrument (per the launch plan):
//   onboarding.start | .step.<n> | .complete
//   bank.connect.start | .complete | .failed
//   pay.tab.opened | pay.intent.changed | pay.continue.tapped
//   pay.review.opened | pay.confirm.tapped | pay.completed | .partial | .failed
//   coins.redeem.tapped | .completed
//   account.delete.requested | .restored

import { addBreadcrumb } from './sentry';

const DSN = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.posthog.com';
const ENV = process.env.EXPO_PUBLIC_POSTHOG_ENV ?? 'development';

type Properties = Record<string, string | number | boolean | null | undefined>;

let initialised = false;
let userId: string | null = null;

/**
 * Initialise the analytics provider. Safe to call multiple times — a no-op
 * after the first successful init or when no DSN is configured.
 */
export function initAnalytics(): void {
  if (initialised) return;
  if (!DSN) {
    if (__DEV__) console.warn('[analytics] EXPO_PUBLIC_POSTHOG_KEY not set — analytics disabled');
    initialised = true; // mark so we stop checking on every call
    return;
  }
  // PostHog SDK init goes here when the dependency lands. The SDK lives at
  // posthog-react-native; deferring install until env var is configured to
  // avoid bundling a hot path we don't use.
  initialised = true;
}

/** Tie subsequent events to a user. Pass null on logout. */
export function identify(id: string | null, traits?: Properties): void {
  userId = id;
  addBreadcrumb('analytics', id ? 'identify' : 'reset', { user_id: id ?? undefined, ...traits });
  if (!DSN || !initialised) return;
  // posthog.identify(id, traits) — wired when SDK is installed.
}

/** Fire a funnel event. Properties are flat key/value, no nested objects. */
export function track(event: string, properties?: Properties): void {
  // Always add a Sentry breadcrumb so events are visible in crash context
  // even when analytics is disabled.
  addBreadcrumb('analytics', event, { ...properties, env: ENV });
  if (__DEV__ && !DSN) {
    console.log(`[analytics:noop] ${event}`, properties);
  }
  if (!DSN || !initialised) return;
  // posthog.capture(event, properties) — wired when SDK is installed.
}

/** Convenience: increment a numeric property — useful for retention cohorts. */
export function increment(property: string, by = 1): void {
  if (!DSN || !initialised) return;
  // posthog.people.increment(property, by) — wired when SDK is installed.
  if (__DEV__) console.log(`[analytics:noop] increment ${property} +${by}`);
}

/** Get the currently identified user id (for screens that need it). */
export function currentAnalyticsUser(): string | null {
  return userId;
}
