// Typed error taxonomy. Client maps `code` → user-facing string; never trust `message`.
// Generic messages for security-sensitive failures to prevent enumeration.

export type ErrorCode =
  | 'invalid_input'
  | 'rate_limited'
  | 'locked_out'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'idempotency_mismatch'
  | 'upstream_error'
  | 'internal_error';

export class ApiError extends Error {
  constructor(
    public code: ErrorCode,
    public status: number,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const Errors = {
  invalidInput: (msg = 'Invalid input', details?: Record<string, unknown>) =>
    new ApiError('invalid_input', 400, msg, details),
  rateLimited: (retryAfterSec: number) =>
    new ApiError('rate_limited', 429, 'Too many requests', { retry_after_sec: retryAfterSec }),
  lockedOut: () =>
    new ApiError('locked_out', 423, 'Account temporarily locked. Try again later.'),
  unauthorized: () => new ApiError('unauthorized', 401, 'Unauthorized'),
  forbidden: () => new ApiError('forbidden', 403, 'Forbidden'),
  upstream: (msg = 'Upstream service unavailable') => new ApiError('upstream_error', 502, msg),
  internal: (msg = 'Internal error') => new ApiError('internal_error', 500, msg),
};

export function jsonResponse(
  body: unknown,
  status: number,
  headers: HeadersInit,
  requestId: string,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      'content-type': 'application/json; charset=utf-8',
      'x-request-id': requestId,
      'cache-control': 'no-store',
    },
  });
}

export function errorResponse(
  err: unknown,
  cors: HeadersInit,
  requestId: string,
): Response {
  if (err instanceof ApiError) {
    return jsonResponse(
      { error: { code: err.code, message: err.message, details: err.details } },
      err.status,
      cors,
      requestId,
    );
  }
  // Never leak internals.
  console.error(JSON.stringify({ level: 'error', request_id: requestId, err: String(err) }));
  return jsonResponse(
    { error: { code: 'internal_error', message: 'Internal error' } },
    500,
    cors,
    requestId,
  );
}
