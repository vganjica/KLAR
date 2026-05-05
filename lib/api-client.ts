// KLAR API client — hardened fetch wrapper for all edge-function calls.
//
// Responsibilities:
//   - per-request timeout + AbortController
//   - exponential backoff retry on 5xx / network (idempotent endpoints only)
//   - X-Request-Id correlation (logged on both ends)
//   - Idempotency-Key for mutations so a retried POST never double-charges
//   - typed ApiError with stable `code` for UI mapping
//   - never throws raw network errors at the UI layer
//
// Design: this is the ONLY way screens should reach the backend. Direct
// `supabase.from(...)` calls are restricted to read-only RLS-protected reads.

import Constants from 'expo-constants';
import { supabase } from './supabase';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const FUNCTIONS_BASE = `${SUPABASE_URL}/functions/v1`;

export type ApiErrorCode =
  | 'invalid_input'
  | 'rate_limited'
  | 'locked_out'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'idempotency_mismatch'
  | 'upstream_error'
  | 'internal_error'
  | 'network_error'
  | 'timeout';

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    public status: number,
    message: string,
    public details?: Record<string, unknown>,
    public requestId?: string,
  ) {
    super(message);
  }
}

export interface CallOptions {
  /** Mutating endpoints set this true so we attach an Idempotency-Key and skip retries. */
  mutating?: boolean;
  /** Override per-request timeout (ms). Default 15s. */
  timeoutMs?: number;
  /** Max retry attempts for non-mutating calls. Default 2. */
  maxRetries?: number;
  /** Caller-supplied idempotency key (e.g. tied to a payment intent). */
  idempotencyKey?: string;
}

const DEFAULT_TIMEOUT = 15_000;

export function randomHex(bytes: number): string {
  // Crypto-safe random — required for idempotency keys to prevent payment
  // double-charge under millisecond-spaced retries. Falls back to Math.random
  // only on platforms missing crypto (shouldn't happen on RN 0.72+).
  const c: any = (globalThis as any).crypto;
  if (c?.getRandomValues) {
    const arr = new Uint8Array(bytes);
    c.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Last-resort fallback. Logged once so we know if we ever hit it in prod.
  if (__DEV__) console.warn('[api-client] crypto.getRandomValues unavailable; idempotency keys are non-cryptographic');
  let out = '';
  for (let i = 0; i < bytes; i++) out += Math.floor(Math.random() * 256).toString(16).padStart(2, '0');
  return out;
}

export function newRequestId(): string {
  // Time-prefixed for log correlation, suffix is crypto-random.
  return `req_${Date.now().toString(36)}_${randomHex(6)}`;
}

export function newIdempotencyKey(): string {
  // 16 bytes (128 bits) — collision-free in practice for any payment-volume scale.
  return `ik_${randomHex(16)}`;
}

async function buildHeaders(opts: CallOptions, requestId: string): Promise<Headers> {
  const h = new Headers({
    'content-type': 'application/json',
    'x-request-id': requestId,
    'x-velo-app-version': String(Constants.expoConfig?.version ?? 'dev'),
    'x-velo-platform': require('react-native').Platform.OS,
  });

  // Attach JWT if we have a session — edge functions read auth.uid() from this.
  const { data } = await supabase.auth.getSession();
  if (data.session?.access_token) {
    h.set('authorization', `Bearer ${data.session.access_token}`);
  }
  // Supabase requires the anon key on the apikey header even with a JWT.
  h.set('apikey', process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!);

  if (opts.mutating) {
    h.set('idempotency-key', opts.idempotencyKey ?? newIdempotencyKey());
  }
  return h;
}

function shouldRetry(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || (status >= 500 && status <= 599);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function callFn<T = unknown>(
  fnName: string,
  body: unknown,
  opts: CallOptions = {},
): Promise<T> {
  const url = `${FUNCTIONS_BASE}/${fnName}`;
  const requestId = newRequestId();
  const headers = await buildHeaders(opts, requestId);
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT;
  const maxRetries = opts.mutating ? 0 : (opts.maxRetries ?? 2);

  let lastErr: ApiError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body ?? {}),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      const text = await res.text();
      const parsed = text ? safeJson(text) : null;

      if (res.ok) {
        return parsed as T;
      }

      const errBody = parsed as { error?: { code?: ApiErrorCode; message?: string; details?: Record<string, unknown> } } | null;
      const code = errBody?.error?.code ?? mapStatusToCode(res.status);
      const msg = errBody?.error?.message ?? res.statusText ?? 'Request failed';
      lastErr = new ApiError(code, res.status, msg, errBody?.error?.details, requestId);

      if (!shouldRetry(res.status) || attempt === maxRetries) {
        throw lastErr;
      }
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof ApiError) {
        if (attempt === maxRetries || !shouldRetry(err.status)) throw err;
        lastErr = err;
      } else if ((err as Error)?.name === 'AbortError') {
        lastErr = new ApiError('timeout', 0, 'Request timed out', undefined, requestId);
        if (attempt === maxRetries) throw lastErr;
      } else {
        lastErr = new ApiError('network_error', 0, 'Network error', { native: String(err) }, requestId);
        if (attempt === maxRetries) throw lastErr;
      }
    }
    // jittered backoff: 200–400ms, 600–1200ms, ...
    const base = 200 * Math.pow(3, attempt);
    await sleep(base + Math.random() * base);
  }

  throw lastErr ?? new ApiError('internal_error', 0, 'Unknown error', undefined, requestId);
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

function mapStatusToCode(status: number): ApiErrorCode {
  switch (status) {
    case 400: return 'invalid_input';
    case 401: return 'unauthorized';
    case 403: return 'forbidden';
    case 404: return 'not_found';
    case 409: return 'conflict';
    case 423: return 'locked_out';
    case 429: return 'rate_limited';
    case 502:
    case 503:
    case 504: return 'upstream_error';
    default: return 'internal_error';
  }
}

/** Map an ApiError to a user-facing string. Centralised so screens don't reinvent. */
export function userMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (err.code) {
    case 'invalid_input': return err.message || 'Please check what you entered.';
    case 'rate_limited': return 'Too many attempts. Please wait a moment.';
    case 'locked_out': return 'Too many failed attempts. Try again in 15 minutes.';
    case 'unauthorized': return 'That code didn\'t work. Try again.';
    case 'forbidden': return 'You don\'t have access to do that.';
    case 'upstream_error': return 'A service we depend on is having trouble. Try again shortly.';
    case 'timeout':
    case 'network_error': return 'Network issue. Check your connection and retry.';
    default: return 'Something went wrong. Please try again.';
  }
}
