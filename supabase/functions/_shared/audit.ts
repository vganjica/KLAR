// Audit-log writer. State-changing edge functions MUST call this.
// Failures are non-fatal (logged), so a backend hiccup never breaks a user flow,
// but every successful state change leaves a trail.

import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

export interface AuditEntry {
  user_id: string | null;
  actor: 'user' | 'system' | 'edge_function';
  action: string;
  target_type?: string;
  target_id?: string | null;
  metadata?: Record<string, unknown>;
  ip_addr?: string | null;
  user_agent?: string | null;
}

export async function audit(admin: SupabaseClient, entry: AuditEntry): Promise<void> {
  try {
    await admin.from('audit_log').insert(entry);
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', msg: 'audit insert failed', err: String(err) }));
  }
}

export function clientIp(req: Request): string | null {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('cf-connecting-ip') ??
    null
  );
}

export function structuredLog(level: 'info' | 'warn' | 'error', requestId: string, fields: Record<string, unknown>) {
  console.log(JSON.stringify({ level, request_id: requestId, ts: new Date().toISOString(), ...fields }));
}
