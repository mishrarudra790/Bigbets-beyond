import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { EmailLog, getEvent } from '../models';
import { bookingUrl, escapeHtml as e } from '../utils';

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

export type EmailType =
  | 'registration_received' | 'registration_approved' | 'registration_rejected' | 'payment_success' | 'payment_failed' | 'payment_refund_due'
  | 'booking_confirmation' | 'room_assignment' | 'event_reminder' | 'joining_instructions' | 'password_reset' | 'access_link' | 'contact';

interface Body {
  title: string;
  paragraphs: string[];
  rows?: [string, string][];
  button?: { label: string; url: string };
  replyTo?: string;
}

function layout({ title, paragraphs, rows = [], button }: Body) {
  return `<!doctype html><html><body style="margin:0;background:#12151b;padding:24px;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#20252D;border-radius:12px;color:#fff">
<tr><td style="padding:24px 28px;border-bottom:3px solid #C18D2D"><div style="font-size:12px;letter-spacing:2px;color:#C18D2D">ABTALKSONAI × ABTECH</div><div style="font-size:20px;font-weight:700">Virtual AI Event Summit 2027</div></td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:22px;margin:0 0 16px">${e(title)}</h1>
${paragraphs.map((p) => `<p style="color:#D6D6D6;line-height:1.6">${e(p)}</p>`).join('')}
${rows.length ? `<table width="100%" style="margin:16px 0;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:8px 0;color:#9aa0aa;border-bottom:1px solid #333a45">${e(k)}</td><td style="padding:8px 0;text-align:right;border-bottom:1px solid #333a45">${e(v)}</td></tr>`).join('')}</table>` : ''}
${button ? `<p style="margin:24px 0"><a href="${e(button.url)}" style="background:#C18D2D;color:#12151b;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700">${e(button.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;color:#7d838d;font-size:12px">Global Virtual Event · Organized by ABTalksOnAI × ABTech</td></tr>
</table></body></html>`;
}

export async function sendMail(to: string, type: EmailType, subject: string, body: Body) {
  let status = env.SMTP_HOST ? 'sent' : 'not_configured';
  let error: string | undefined;
  try {
    const text = [body.title, ...body.paragraphs, ...(body.rows ?? []).map(([k, v]) => `${k}: ${v}`), body.button ? `${body.button.label}: ${body.button.url}` : ''].join('\n\n');
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text, replyTo: body.replyTo, html: layout(body) });
    // Without SMTP, developers still need the links; this never runs in production.
    if (!env.SMTP_HOST && env.NODE_ENV === 'development') console.log(`[email:not-sent] ${type} -> ${to}\n${text}\n`);
  } catch (err) {
    status = 'failed';
    error = (err as Error).message;
    console.error(`Email ${type} failed: ${error}`);
  }
  await EmailLog.create({ to, type, subject, status, error }).catch(() => {});
}

type Reg = { registrationId: string; fullName: string; email: string; registrationStatus: string; paymentStatus: string; amount: number; currency: string };

const COPY = {
  registration_received: { subject: 'Registration received', title: 'We have your registration', text: 'Thank you for registering. Use your private link below to follow its status or complete payment.' },
  registration_approved: { subject: 'Registration approved', title: 'You are approved', text: 'Your application for the summit has been approved.' },
  registration_rejected: { subject: 'Registration update', title: 'Application not approved', text: 'We are unable to approve your application this time. If a payment was taken, our team will process the refund.' },
  payment_success: { subject: 'Payment receipt', title: 'Payment received', text: 'We have verified your payment. Keep this email as your receipt.' },
  payment_failed: { subject: 'Payment unsuccessful', title: 'Your payment did not go through', text: 'No booking has been confirmed. You can retry from your private link while your seat hold is active.' },
  payment_refund_due: { subject: 'Payment received, refund due', title: 'We could not apply your payment', text: 'Your payment arrived but could not be applied to a booking, either because the seat was no longer available or because it was a duplicate. Our team will refund it. Contact us with your Registration ID if you have questions.' },
  booking_confirmation: { subject: 'Booking confirmed', title: 'Your seat is confirmed', text: 'We look forward to seeing you at the summit.' },
};

export async function notifyRegistration(type: keyof typeof COPY, reg: Reg, extraRows: [string, string][] = []) {
  const c = COPY[type];
  await sendMail(reg.email, type, `${c.subject} – ${reg.registrationId}`, {
    title: c.title,
    paragraphs: [`Hello ${reg.fullName},`, c.text],
    rows: [
      ['Registration ID', reg.registrationId],
      ['Registration status', reg.registrationStatus.replace(/_/g, ' ')],
      ['Payment status', reg.paymentStatus.replace(/_/g, ' ')],
      ...(reg.amount > 0 ? ([['Amount', `${reg.currency} ${reg.amount.toFixed(2)}`]] as [string, string][]) : []),
      ...extraRows,
    ],
    button: { label: 'View my booking', url: bookingUrl(reg.registrationId) },
  });
}

type Person = { registrationId: string; fullName: string; email: string };

export async function notifyRoom(reg: Person, roomName: string) {
  await sendMail(reg.email, 'room_assignment', `Room assignment – ${roomName}`, {
    title: 'You have a virtual room',
    paragraphs: [`Hello ${reg.fullName},`, 'You have been assigned to a leader-led room. Join from your private booking page; please do not share that link.'],
    rows: [['Room', roomName], ['Registration ID', reg.registrationId]],
    button: { label: 'Open my booking', url: bookingUrl(reg.registrationId) },
  });
}

export async function notifyEvent(type: 'event_reminder' | 'joining_instructions', reg: Person, roomName?: string) {
  const event = await getEvent();
  const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(event.startTime);
  await sendMail(reg.email, type, type === 'event_reminder' ? `Reminder: ${event.name}` : `How to join ${event.name}`, {
    title: type === 'event_reminder' ? 'The summit is almost here' : 'Your joining instructions',
    paragraphs: [
      `Hello ${reg.fullName},`,
      'Open your private booking page and press "Join room". Please join 10 minutes early, use a stable connection, and keep your link private.',
    ],
    rows: [['Starts', `${when} IST`], ['Room', roomName ?? 'To be assigned'], ['Registration ID', reg.registrationId]],
    button: { label: 'Open my booking', url: bookingUrl(reg.registrationId) },
  });
}

// Email is sent after the database commit and must never fail the request.
const pending = new Set<Promise<unknown>>();
export function queueMail(job: () => Promise<unknown>) {
  const p: Promise<unknown> = job()
    .catch((err) => console.error('Email job failed', err))
    .finally(() => pending.delete(p));
  pending.add(p);
}
export const flushMail = () => Promise.all([...pending]);
