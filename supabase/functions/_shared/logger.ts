// Structured logger — closes PRODUCT_AUDIT.md tier 5.2 (no structured logging
// beyond stdout). Writes single-line JSON with a stable schema so external
// log routers (Logflare / Axiom / Datadog) can index without parsing rules.
//
// Schema:
//   {
//     ts: ISO8601,
//     level: 'debug' | 'info' | 'warn' | 'error',
//     msg: string,
//     request_id?: string,
//     user_id?: string,
//     route?: string,         // e.g. 'payment-init'
//     latency_ms?: number,    // when wrapped via withTiming()
//     status?: number,        // HTTP status code returned to caller
//     // …all other fields are passed through verbatim from `data`
//   }
//
// Drop-in replacement for the older `structuredLog()` in audit.ts — both
// names are exported for backward-compat while we migrate callers.

type Level = 'debug' | 'info' | 'warn' | 'error';

interface LogFields {
  request_id?: string;
  user_id?: string;
  route?: string;
  latency_ms?: number;
  status?: number;
  [k: string]: unknown;
}

const SERVICE = Deno.env.get('KLAR_SERVICE_NAME') ?? 'edge-fn';
const ENV = Deno.env.get('DENO_ENV') ?? Deno.env.get('NODE_ENV') ?? 'development';

function emit(level: Level, msg: string, fields: LogFields = {}): void {
  const line = {
    ts: new Date().toISOString(),
    level,
    service: SERVICE,
    env: ENV,
    msg,
    ...fields,
  };
  // Use console.error for warn/error so Supabase log routing tags severity correctly.
  const writer = level === 'error' || level === 'warn' ? console.error : console.log;
  try {
    writer(JSON.stringify(line));
  } catch {
    // JSON.stringify can fail on circular refs in `fields`. Fall back to a
    // safe shape that still preserves the message.
    writer(JSON.stringify({ ts: line.ts, level, msg: line.msg, error: 'log_serialise_failed' }));
  }
}

export const logger = {
  debug: (msg: string, fields?: LogFields) => emit('debug', msg, fields),
  info: (msg: string, fields?: LogFields) => emit('info', msg, fields),
  warn: (msg: string, fields?: LogFields) => emit('warn', msg, fields),
  error: (msg: string, fields?: LogFields) => emit('error', msg, fields),
};

/** Backward-compat alias for callers using the legacy `structuredLog()` shape. */
export function structuredLog(
  level: Level,
  requestId: string,
  fields: LogFields = {},
): void {
  const msg = String((fields.msg as string) ?? 'event');
  const rest = { ...fields };
  delete (rest as { msg?: unknown }).msg;
  emit(level, msg, { request_id: requestId, ...rest });
}

/**
 * Wrap a handler with timing + start/end logs. Use in edge functions like:
 *
 *   Deno.serve(withTiming('payment-init', async (req, log) => { ... return resp; }));
 */
export function withTiming(
  route: string,
  handler: (req: Request, log: typeof logger) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();
    const start = performance.now();
    const scoped = {
      debug: (msg: string, fields?: LogFields) =>
        emit('debug', msg, { request_id: requestId, route, ...fields }),
      info: (msg: string, fields?: LogFields) =>
        emit('info', msg, { request_id: requestId, route, ...fields }),
      warn: (msg: string, fields?: LogFields) =>
        emit('warn', msg, { request_id: requestId, route, ...fields }),
      error: (msg: string, fields?: LogFields) =>
        emit('error', msg, { request_id: requestId, route, ...fields }),
    };
    scoped.info('request received', { method: req.method });
    try {
      const resp = await handler(req, scoped);
      scoped.info('request completed', {
        latency_ms: Math.round(performance.now() - start),
        status: resp.status,
      });
      return resp;
    } catch (e) {
      scoped.error('handler threw', {
        latency_ms: Math.round(performance.now() - start),
        error: String((e as Error).message ?? e),
      });
      throw e;
    }
  };
}
