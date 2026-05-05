// Sentry wrapper — env-gated. No-op until EXPO_PUBLIC_SENTRY_DSN is set,
// so dev builds without a DSN stay silent and don't ship events.
//
// PII is stripped via beforeSend before any event leaves the device.
// Phone, full_name, address, postal_code, DOB, etc. never reach Sentry.

import * as Sentry from '@sentry/react-native';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
const ENV = process.env.EXPO_PUBLIC_SENTRY_ENV ?? 'development';

let initialized = false;

export function initSentry(): void {
  if (initialized) return;
  if (!DSN) {
    if (__DEV__) console.warn('[sentry] EXPO_PUBLIC_SENTRY_DSN not set — Sentry disabled');
    return;
  }
  Sentry.init({
    dsn: DSN,
    environment: ENV,
    tracesSampleRate: 0.2,
    enableAutoSessionTracking: true,
    // Strip PII before send. Anything sensitive must never leave the device.
    beforeSend: (event) => {
      if (event?.request?.headers && 'authorization' in event.request.headers) {
        delete (event.request.headers as Record<string, unknown>).authorization;
      }
      if (event?.user) {
        if ('phone' in event.user) delete (event.user as Record<string, unknown>).phone;
        if (event.user.email) event.user.email = `${event.user.id ?? 'unknown'}@redacted`;
      }
      const strip = [
        'phone', 'full_name', 'street_address', 'postal_code',
        'date_of_birth', 'login_id', 'pad_agreement_id', 'sin', 'token',
      ];
      const scrub = (obj: unknown) => {
        if (!obj || typeof obj !== 'object') return;
        const o = obj as Record<string, unknown>;
        for (const k of strip) if (k in o) o[k] = '<redacted>';
        for (const v of Object.values(o)) if (v && typeof v === 'object') scrub(v);
      };
      scrub(event?.extra);
      scrub(event?.contexts);
      return event;
    },
  });
  initialized = true;
}

export function setSentryUser(userId: string | null): void {
  if (!DSN || !initialized) return;
  if (userId) Sentry.setUser({ id: userId });
  else Sentry.setUser(null);
}

export function captureError(err: unknown, context?: Record<string, unknown>): void {
  if (!DSN || !initialized) {
    if (__DEV__) console.error('[sentry-noop]', err, context);
    return;
  }
  if (context) Sentry.setContext('extra', context);
  Sentry.captureException(err);
}

export function addBreadcrumb(category: string, message: string, data?: Record<string, unknown>): void {
  if (!DSN || !initialized) return;
  Sentry.addBreadcrumb({ category, message, data, level: 'info' });
}
