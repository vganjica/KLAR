// Receipt builder — renders an HTML payment receipt to a shareable PDF via
// expo-print and expo-sharing. Closes PRODUCT_AUDIT.md tier 4.3 (no working
// receipt). Pure functions for the HTML so we can unit-test against snapshots
// without spinning up the print pipeline.

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export interface ReceiptAllocation {
  card_name: string;
  bank: string;
  last4: string;
  amount: number;
  status: 'pending' | 'submitted' | 'confirmed' | 'failed' | 'timeout';
  failed_reason?: string | null;
}

export interface ReceiptPayment {
  reference_number: string | null;
  mode: 'full' | 'custom' | 'insufficient' | null;
  aggregate_status: 'processing' | 'partial' | 'completed' | 'failed';
  total_amount: number;
  fee: number;
  created_at: string | null;
  source_institution?: string | null;
  source_last4?: string | null;
}

export interface ReceiptInput {
  payment: ReceiptPayment;
  allocations: ReceiptAllocation[];
}

/* ============================================================
 * Pure HTML builder — exported for tests.
 * ============================================================ */

export function buildReceiptHtml(input: ReceiptInput): string {
  const { payment, allocations } = input;
  const totalAlloc = allocations.reduce((s, a) => s + a.amount, 0);
  const totalDebit = totalAlloc + payment.fee;
  const dateStr = payment.created_at
    ? new Date(payment.created_at).toLocaleString('en-CA', {
        dateStyle: 'long',
        timeStyle: 'short',
      })
    : new Date().toLocaleString('en-CA', { dateStyle: 'long', timeStyle: 'short' });

  const aggregateLabel: Record<ReceiptPayment['aggregate_status'], string> = {
    processing: 'Processing',
    partial: 'Partial — review legs',
    completed: 'Completed',
    failed: 'Failed',
  };
  const aggregateColor: Record<ReceiptPayment['aggregate_status'], string> = {
    processing: '#637DFF',
    partial: '#F59E0B',
    completed: '#22C55E',
    failed: '#F43F5E',
  };
  const aggregateBg: Record<ReceiptPayment['aggregate_status'], string> = {
    processing: 'rgba(99,125,255,0.10)',
    partial: 'rgba(245,158,11,0.10)',
    completed: 'rgba(34,197,94,0.10)',
    failed: 'rgba(244,63,94,0.10)',
  };

  const modeCopy: Record<NonNullable<ReceiptPayment['mode']>, string> = {
    full: 'Pay In Full',
    custom: 'Custom Amount (Smart Split)',
    insufficient: 'Smart Split — insufficient funds',
  };

  const allocationRows = allocations
    .map((a) => {
      const statusColor =
        a.status === 'confirmed' ? '#22C55E' :
        a.status === 'failed' || a.status === 'timeout' ? '#F43F5E' :
        a.status === 'submitted' ? '#637DFF' : '#9CA3AF';
      return `
        <tr>
          <td>
            <div class="card-name">${escapeHtml(a.card_name || a.bank)}</div>
            <div class="card-last4">····${escapeHtml(a.last4 || '0000')}</div>
            ${a.failed_reason ? `<div class="failed-reason">${escapeHtml(a.failed_reason)}</div>` : ''}
          </td>
          <td class="status-cell">
            <span class="status-pill" style="color:${statusColor};border-color:${statusColor};">${a.status.toUpperCase()}</span>
          </td>
          <td class="amount-cell">$${fmt(a.amount)}</td>
        </tr>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>KLAR receipt ${escapeHtml(payment.reference_number ?? '')}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Helvetica', 'Arial', sans-serif; color: #0F1422; margin: 32px 40px; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 18px; border-bottom: 2px solid #C9AB72; }
  .brand { font-family: 'Georgia', serif; font-style: italic; font-size: 28px; color: #C9AB72; letter-spacing: 1px; }
  .meta { text-align: right; font-size: 11px; color: #6B7280; line-height: 1.6; }
  .meta strong { color: #0F1422; font-size: 13px; display: block; margin-top: 2px; letter-spacing: 1px; }
  .ref-block { margin: 24px 0 12px; padding: 16px 20px; background: #FAF7F0; border-left: 4px solid #C9AB72; border-radius: 4px; }
  .ref-label { font-size: 10px; color: #6B7280; letter-spacing: 1.4px; text-transform: uppercase; margin-bottom: 4px; }
  .ref-value { font-family: 'Courier New', monospace; font-size: 18px; color: #0F1422; letter-spacing: 1px; font-weight: 700; }
  .agg-banner { display: inline-block; padding: 6px 14px; border-radius: 99px; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; margin-top: 12px; font-weight: 700; }
  .section-title { font-size: 10px; letter-spacing: 1.6px; color: #6B7280; text-transform: uppercase; margin: 24px 0 8px; }
  .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #F1F0EB; font-size: 13px; }
  .row strong { font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { font-size: 10px; letter-spacing: 1.4px; color: #6B7280; text-transform: uppercase; text-align: left; padding: 8px 0; border-bottom: 1px solid #E5E7EB; font-weight: 600; }
  td { padding: 12px 0; border-bottom: 1px solid #F3F4F6; vertical-align: top; }
  td.status-cell { width: 110px; }
  td.amount-cell { width: 110px; text-align: right; font-family: 'Courier New', monospace; font-size: 14px; font-weight: 600; }
  .card-name { font-weight: 600; font-size: 14px; color: #0F1422; }
  .card-last4 { font-family: 'Courier New', monospace; font-size: 11px; color: #6B7280; margin-top: 2px; letter-spacing: 1px; }
  .failed-reason { font-size: 11px; color: #F43F5E; margin-top: 4px; font-style: italic; }
  .status-pill { display: inline-block; padding: 3px 10px; border: 1px solid; border-radius: 99px; font-size: 9px; font-weight: 700; letter-spacing: 1px; }
  .totals { margin-top: 16px; padding-top: 8px; border-top: 2px solid #0F1422; }
  .totals .row.total { font-size: 16px; font-weight: 700; padding: 12px 0; border-bottom: none; }
  .totals .row.total .amount { color: #C9AB72; font-family: 'Courier New', monospace; }
  .footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid #E5E7EB; font-size: 10px; color: #6B7280; line-height: 1.6; }
  .footer strong { color: #0F1422; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">klar.</div>
      <div style="font-size:10px;color:#6B7280;letter-spacing:1.4px;margin-top:6px;">PAYMENT RECEIPT</div>
    </div>
    <div class="meta">
      <span>Issued</span>
      <strong>${escapeHtml(dateStr)}</strong>
    </div>
  </div>

  <div class="ref-block">
    <div class="ref-label">Reference number</div>
    <div class="ref-value">${escapeHtml(payment.reference_number ?? '—')}</div>
    <div class="agg-banner" style="background:${aggregateBg[payment.aggregate_status]};color:${aggregateColor[payment.aggregate_status]};">
      ${escapeHtml(aggregateLabel[payment.aggregate_status])}
    </div>
  </div>

  ${payment.source_institution ? `
  <div class="section-title">Source account</div>
  <div class="row"><span>${escapeHtml(payment.source_institution)}</span><strong>····${escapeHtml(payment.source_last4 ?? '0000')}</strong></div>
  ` : ''}

  ${payment.mode ? `
  <div class="section-title">Payment mode</div>
  <div class="row"><span>${escapeHtml(modeCopy[payment.mode])}</span></div>
  ` : ''}

  <div class="section-title">Allocation</div>
  <table>
    <thead>
      <tr><th>Card</th><th>Status</th><th style="text-align:right;">Amount</th></tr>
    </thead>
    <tbody>${allocationRows}</tbody>
  </table>

  <div class="totals">
    <div class="row"><span>Allocation total</span><span>$${fmt(totalAlloc)}</span></div>
    <div class="row"><span>Processing fee (0.5%)</span><span>$${fmt(payment.fee)}</span></div>
    <div class="row total"><span>Total debit</span><span class="amount">$${fmt(totalDebit)}</span></div>
  </div>

  <div class="footer">
    <strong>KLAR</strong>${' · '}Canadian credit card payment optimisation${' · '}ca-central-1<br/>
    Reference numbers can be quoted to support: <strong>support@klar.cards</strong><br/>
    This receipt is your record of the payment instruction. Confirmation per leg arrives via push + email.
  </div>
</body></html>`;
}

/* ============================================================
 * Render + share. Side-effecting wrappers around expo-print + expo-sharing.
 * ============================================================ */

export async function generateReceiptPdf(input: ReceiptInput): Promise<{ uri: string }> {
  const html = buildReceiptHtml(input);
  const { uri } = await Print.printToFileAsync({
    html,
    base64: false,
  });
  return { uri };
}

export async function shareReceipt(input: ReceiptInput): Promise<{ ok: boolean; reason?: string }> {
  try {
    const { uri } = await generateReceiptPdf(input);
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      return { ok: false, reason: 'Sharing is not available on this device.' };
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'KLAR payment receipt',
      UTI: 'com.adobe.pdf',
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e as Error).message ?? 'Failed to share receipt.' };
  }
}

/* ============================================================
 * Helpers
 * ============================================================ */

function fmt(n: number): string {
  return n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
