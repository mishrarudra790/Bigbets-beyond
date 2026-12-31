import { createHmac, randomUUID } from 'crypto';
import { env } from '../config/env';

// ABT-Mailer, the team's Amazon SES sender. Contract: POST {ABT_MAILER_URL}/api/emails/transactional with our own
// subject, html and text, signed HMAC-SHA256 over `${timestamp}.${body}`. It never sends the same eventId twice.

const kinds = env.EMAIL_VIA_ABT_KINDS.split(',').map((k) => k.trim()).filter(Boolean);
// Addresses that can never receive mail (test data). Bounces from them would harm the sender's standing.
const RESERVED = /(\.(test|example|invalid|localhost)|@example\.(com|org|net))$/i;

/** Whether this kind of email goes through ABT-Mailer: it is set up and EMAIL_VIA_ABT_KINDS names the kind (or *). */
export const viaAbt = (kind: string) => Boolean(env.ABT_MAILER_URL && env.ABT_MAILER_HMAC_SECRET) && (kinds.includes('*') || kinds.includes(kind));
export const undeliverable = (to: string) => RESERVED.test(to);

export async function sendViaAbt(m: { kind: string; to: string; subject: string; html: string; text: string; replyTo?: string; essential: boolean; sensitive: boolean }) {
  const body = JSON.stringify({
    eventType: `summit.${m.kind}`,
    eventId: `summit-${m.kind}-${randomUUID()}`,
    recipient: { email: m.to },
    content: { subject: m.subject, html: m.html, text: m.text },
    category: m.essential ? 'TRANSACTIONAL_ESSENTIAL' : 'TRANSACTIONAL_NONESSENTIAL',
    ...(m.sensitive ? { sensitive: true } : {}),
    overrides: { fromEmail: env.MAIL_FROM_EMAIL, fromName: env.MAIL_FROM_NAME, replyTo: m.replyTo || env.MAIL_FROM_EMAIL },
  });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac('sha256', env.ABT_MAILER_HMAC_SECRET).update(`${timestamp}.${body}`).digest('hex');
  const res = await fetch(new URL('/api/emails/transactional', env.ABT_MAILER_URL), {
    method: 'POST', body, signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', 'X-ABTalks-Timestamp': timestamp, 'X-ABTalks-Signature': `v1=${signature}` },
  });
  const answer: any = await res.json().catch(() => null);
  // Only the mailer's verdict is reported: the message itself may hold a private link.
  if (!res.ok || !['enqueued', 'duplicate'].includes(answer?.status)) throw new Error(`ABT-Mailer did not accept it (${res.status} ${String(answer?.status ?? answer?.error ?? '').slice(0, 80)})`);
}
