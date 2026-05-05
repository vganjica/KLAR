// Email backstop helper — closes PRODUCT_AUDIT.md tier 4.8 (no email backstop
// for payment confirmations). Provider-agnostic — ships today against a
// no-op stdout impl, swaps to Postmark / Resend / Sendgrid by setting
// EMAIL_PROVIDER + the matching API key env var.
//
// Templates ship inline (small, scannable, no jinja runtime). Each template
// returns { subject, text, html } so we can satisfy both inboxes that show
// only text and those that render HTML.

import { logger } from './logger.ts';

const PROVIDER = (Deno.env.get('EMAIL_PROVIDER') ?? 'noop').toLowerCase();
const FROM_ADDRESS = Deno.env.get('EMAIL_FROM') ?? 'KLAR <hello@klar.cards>';
const REPLY_TO = Deno.env.get('EMAIL_REPLY_TO') ?? 'support@klar.cards';

interface SendArgs {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  /** Tag for analytics / suppression rules (e.g. 'transactional', 'security'). */
  tag?: string;
}

interface SendResult {
  ok: boolean;
  providerMessageId?: string;
  reason?: string;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Provider impls
 * ───────────────────────────────────────────────────────────────────────────── */
async function sendViaPostmark(args: SendArgs): Promise<SendResult> {
  const token = Deno.env.get('POSTMARK_TOKEN');
  if (!token) return { ok: false, reason: 'POSTMARK_TOKEN not set' };
  const res = await fetch('https://api.postmarkapp.com/email', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Postmark-Server-Token': token,
    },
    body: JSON.stringify({
      From: FROM_ADDRESS,
      To: args.to,
      Subject: args.subject,
      TextBody: args.text,
      HtmlBody: args.html ?? args.text,
      ReplyTo: args.replyTo ?? REPLY_TO,
      Tag: args.tag ?? 'transactional',
      MessageStream: 'outbound',
    }),
  });
  if (!res.ok) {
    return { ok: false, reason: `postmark ${res.status}: ${await res.text()}` };
  }
  const body = await res.json().catch(() => ({}));
  return { ok: true, providerMessageId: body?.MessageID };
}

async function sendViaResend(args: SendArgs): Promise<SendResult> {
  const token = Deno.env.get('RESEND_API_KEY');
  if (!token) return { ok: false, reason: 'RESEND_API_KEY not set' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: args.to,
      subject: args.subject,
      text: args.text,
      html: args.html ?? args.text,
      reply_to: args.replyTo ?? REPLY_TO,
      tags: args.tag ? [{ name: 'tag', value: args.tag }] : undefined,
    }),
  });
  if (!res.ok) {
    return { ok: false, reason: `resend ${res.status}: ${await res.text()}` };
  }
  const body = await res.json().catch(() => ({}));
  return { ok: true, providerMessageId: body?.id };
}

function sendViaNoop(args: SendArgs): SendResult {
  logger.info('email noop send', {
    to: args.to,
    subject: args.subject,
    tag: args.tag ?? 'transactional',
    body_chars: args.text.length,
  });
  return { ok: true, providerMessageId: 'noop' };
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Public API
 * ───────────────────────────────────────────────────────────────────────────── */
export async function sendEmail(args: SendArgs): Promise<SendResult> {
  try {
    switch (PROVIDER) {
      case 'postmark': return await sendViaPostmark(args);
      case 'resend':   return await sendViaResend(args);
      case 'noop':
      default:         return sendViaNoop(args);
    }
  } catch (e) {
    logger.error('email send failed', { provider: PROVIDER, error: String(e) });
    return { ok: false, reason: String((e as Error).message ?? e) };
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Templates
 * ───────────────────────────────────────────────────────────────────────────── */

export function paymentSuccessTemplate(opts: {
  referenceNumber: string;
  totalDebit: number;
  cardCount: number;
  bankName: string;
  bankLast4: string;
  coinsEarned: number;
}) {
  const subject = `KLAR · payment sent · ${opts.referenceNumber}`;
  const fmt = (n: number) =>
    n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const text =
    `Your KLAR payment cleared.\n\n` +
    `Reference: ${opts.referenceNumber}\n` +
    `Total debit: $${fmt(opts.totalDebit)}\n` +
    `Cards paid: ${opts.cardCount}\n` +
    `From: ${opts.bankName} ····${opts.bankLast4}\n` +
    `Earned: ${fmt(opts.coinsEarned)} KLAR Coins\n\n` +
    `Quote your reference number if you need support: ${opts.referenceNumber}\n` +
    `support@klar.cards · ca-central-1`;
  return { subject, text };
}

export function paymentPartialTemplate(opts: {
  referenceNumber: string;
  cardsPaid: number;
  cardsFailed: number;
}) {
  const subject = `KLAR · partial payment · ${opts.referenceNumber}`;
  const text =
    `Some legs of your KLAR payment need attention.\n\n` +
    `Reference: ${opts.referenceNumber}\n` +
    `Cards paid: ${opts.cardsPaid}\n` +
    `Cards needing retry: ${opts.cardsFailed}\n\n` +
    `Open the app to see which cards failed and retry them. Funds for failed legs were not moved.\n\n` +
    `support@klar.cards`;
  return { subject, text };
}

export function emailVerificationTemplate(opts: { magicLink: string }) {
  const subject = `Verify your KLAR email`;
  const text =
    `Tap the link below to confirm this email address.\n\n` +
    `${opts.magicLink}\n\n` +
    `This link expires in 24 hours. If you didn't request it, ignore this email.\n\n` +
    `support@klar.cards`;
  return { subject, text };
}

export function recoveryCodeUsedTemplate(opts: { remaining: number; ipCountry?: string | null }) {
  const subject = `KLAR · recovery code used`;
  const text =
    `A recovery code was just used on your KLAR account.\n\n` +
    `Codes remaining: ${opts.remaining}\n` +
    (opts.ipCountry ? `Approximate location: ${opts.ipCountry}\n` : '') +
    `\nIf this wasn't you, change your phone number and revoke device sessions immediately:\n` +
    `support@klar.cards`;
  return { subject, text };
}
