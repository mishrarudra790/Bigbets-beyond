import { waitUntil } from '@vercel/functions';
import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { EmailLog, Registration, getEvent } from '../models';
import { sendViaAbt, undeliverable, viaAbt } from './abtMailer';
import { ticketFor } from './ticketDesign';
import { printable, ticketPdfFile } from './ticketPdf';
import { bookingUrl, clientUrls, escapeHtml as e } from '../utils';

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

export type EmailType =
  | 'experience_invite'
  | 'pass_invite'
  | 'registration_received' | 'registration_approved' | 'registration_rejected'
  | 'booking_confirmation' | 'room_assignment' | 'event_reminder' | 'joining_instructions' | 'password_reset' | 'email_verification' | 'access_link' | 'contact' | 'guest_room_invitation' | 'temp_event';

interface Body {
  title: string;
  paragraphs: string[];
  rows?: [string, string][];
  button?: { label: string; url: string };
  replyTo?: string;
  brand?: string; // another event's name in place of the summit's
  organizer?: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  account?: boolean; // about the person's sign-in: drawn in the ABTalksOnAI style
  closing?: string[]; // lines under the button
  ticket?: { brand: string; date: string; title: string; subtitle: string; name: string; label: string; footer: string; scan: string; id: string; qr: string };
}

/** The ticket drawn with tables, so it shows in every mail app without an attachment. The code is below, so it fits a phone. */
function ticketCard(t: NonNullable<Body['ticket']>) {
  const cell = 'color:#ffffff;font-family:Arial,sans-serif';
  return `<table role="presentation" width="100%" style="margin:8px 0 6px;border-collapse:separate;border-spacing:0">
<tr><td bgcolor="#2b3a4b" style="${cell};padding:20px;border-radius:14px 14px 0 0;background:linear-gradient(120deg,#151c24,#5b7186)">
<table role="presentation" width="100%"><tr><td style="${cell};font-size:15px;font-weight:700">${e(t.brand)}</td><td align="right" style="${cell};font-size:12px;font-weight:700;letter-spacing:1px">${e(t.date)}</td></tr></table>
<div style="font-size:22px;font-weight:700;letter-spacing:1px;margin-top:14px">${e(t.title)}</div>
<div style="font-size:11px;letter-spacing:3px;margin-top:4px">${e(t.subtitle)}</div>
<div style="font-size:21px;font-weight:700;margin-top:20px;text-transform:uppercase;word-break:break-word">${e(t.name)}</div>
<div style="font-size:12px;letter-spacing:2px;margin-top:6px">${e(t.label)}</div>
<div style="font-size:11px;margin-top:14px;padding-top:10px;border-top:1px solid #9fb0c0">${e(t.footer)}</div>
</td></tr>
<tr><td bgcolor="#000000" align="center" style="${cell};padding:18px;border-radius:0 0 14px 14px;border-top:2px dashed #ffffff">
<img src="${e(t.qr)}" width="140" height="140" alt="QR code for the event page" style="display:block;background:#ffffff;padding:8px;border-radius:6px">
<div style="font-size:11px;letter-spacing:3px;margin-top:10px">${e(t.scan)}</div>
<div style="font-size:14px;font-weight:700;margin-top:6px">${e(t.id)}</div>
</td></tr></table>`;
}

/** Light, like the ABTalksOnAI website, and one column that shrinks to fit a phone. */
function accountLayout({ title, paragraphs, button, closing = [], ticket }: Body) {
  const line = (p: string) => `<p style="margin:0 0 14px;line-height:1.6;white-space:pre-line">${e(p)}</p>`;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#F2E9DF;padding:16px;font-family:Inter,Segoe UI,Arial,sans-serif;color:#16325C">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#FAF7F2;border:1px solid #E0CDBA;border-radius:16px">
<tr><td style="padding:20px 24px;border-bottom:3px solid #215AC5"><img src="${e(clientUrls[0])}/abtalks-logo.png" width="180" alt="ABTalksOnAI" style="display:block;max-width:70%;height:auto"></td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:22px;margin:0 0 16px">${e(title)}</h1>
${paragraphs.map(line).join('')}
${ticket ? ticketCard(ticket) : ''}
${button ? `<p style="margin:22px 0"><a href="${e(button.url)}" style="display:inline-block;background:#2057A6;color:#ffffff;padding:14px 26px;border-radius:999px;text-decoration:none;font-weight:700">${e(button.label)}</a></p>` : ''}
${closing.map(line).join('')}
</td></tr>
</table></body></html>`;
}

function layout({ title, paragraphs, rows = [], button, brand, organizer }: Body) {
  return `<!doctype html><html><body style="margin:0;background:#12151b;padding:24px;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#20252D;border-radius:12px;color:#fff">
<tr><td style="padding:24px 28px;border-bottom:3px solid #C18D2D"><div style="font-size:12px;letter-spacing:2px;color:#C18D2D">${organizer ? e(organizer.toUpperCase()) : 'ABTALKSONAI × ABTECH'}</div><div style="font-size:20px;font-weight:700">${e(brand ?? 'Virtual AI Event Summit 2027')}</div></td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:22px;margin:0 0 16px">${e(title)}</h1>
${paragraphs.map((p) => `<p style="color:#D6D6D6;line-height:1.6">${e(p)}</p>`).join('')}
${rows.length ? `<table width="100%" style="margin:16px 0;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:8px 0;color:#9aa0aa;border-bottom:1px solid #333a45">${e(k)}</td><td style="padding:8px 0;text-align:right;border-bottom:1px solid #333a45">${e(v)}</td></tr>`).join('')}</table>` : ''}
${button ? `<p style="margin:24px 0"><a href="${e(button.url)}" style="background:#C18D2D;color:#12151b;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700">${e(button.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;color:#7d838d;font-size:12px">${brand ? `Organized by ${e(organizer || 'ABTalksOnAI')}` : 'Global Virtual Event · Organized by ABTalksOnAI × ABTech'}</td></tr>
</table></body></html>`;
}

export async function sendMail(to: string, type: EmailType, subject: string, body: Body): Promise<'sent' | 'not_configured' | 'failed'> {
  const abt = viaAbt(type) && !undeliverable(to);
  const configured = abt || Boolean(env.SMTP_HOST);
  let status = configured ? 'sent' : 'not_configured';
  let error: string | undefined;
  try {
    // ABT-Mailer carries no files: a ticket is then opened from its link instead.
    if (abt && body.attachments?.length) body = { ...body, attachments: undefined, paragraphs: body.paragraphs.map((p) => (p === TICKET_ATTACHED ? 'Your personal ticket is on your booking page: use the button below.' : p)) };
    const text = [body.title, ...body.paragraphs, ...(body.rows ?? []).map(([k, v]) => `${k}: ${v}`), body.button ? `${body.button.label}: ${body.button.url}` : '', ...(body.closing ?? []), body.ticket ? `Ticket ${body.ticket.id} · ${body.ticket.name} · ${body.ticket.footer}` : ''].join('\n\n');
    const html = body.account ? accountLayout(body) : layout(body);
    const sensitive = type === 'password_reset' || Boolean(body.button?.url.includes('#token='));
    if (abt) await sendViaAbt({ kind: type, to, subject, html, text, replyTo: body.replyTo, essential: type !== 'event_reminder', sensitive });
    else await transport.sendMail({ from: env.MAIL_FROM, to, subject, text, replyTo: body.replyTo, html, attachments: body.attachments });
    // Without SMTP, developers still need the links; this never runs in production.
    if (!configured && env.NODE_ENV === 'development') console.log(`[email:not-sent] ${type} -> ${to}\n${text}\n`);
  } catch (err) {
    status = 'failed';
    error = (err as Error).message;
    console.error(`Email ${type} failed: ${error}`);
  }
  await EmailLog.create({ to, type, subject, status, error }).catch(() => {});
  return status as 'sent' | 'not_configured' | 'failed';
}

type Reg = { registrationId: string; fullName: string; email: string; registrationStatus: string };

const TICKET_ATTACHED = 'Your personal ticket is attached.';

const COPY = {
  registration_received: { subject: 'Registration received', title: 'We have your registration', text: 'Thank you for registering. Use your private link below to follow its status.' },
  registration_approved: { subject: 'Registration approved', title: 'You are approved', text: 'Your application for the summit has been approved.' },
  registration_rejected: { subject: 'Registration update', title: 'Application not approved', text: 'We are unable to approve your application this time.' },
  booking_confirmation: { subject: 'Booking confirmed', title: 'Your seat is confirmed', text: 'We look forward to seeing you at the summit.' },
};

/** The personal ticket as a PDF. If it cannot be drawn, the email still goes, with the link to the ticket. */
async function ticketAttachment(registrationId: string) {
  try {
    const reg = await Registration.findOne({ registrationId });
    if (!reg || (reg.ticketStatus ?? 'active') !== 'active' || !printable(reg.fullName)) return [];
    const ticket = await ticketFor(reg);
    if (!ticket) return [];
    return [{ filename: `BEYOND-Ticket-${ticket.ticketId}.pdf`, content: await ticketPdfFile(ticket.ops), contentType: 'application/pdf' }];
  } catch (err) {
    console.error('Ticket attachment failed', err);
    return [];
  }
}

export async function notifyRegistration(type: keyof typeof COPY, reg: Reg) {
  const c = COPY[type];
  const attachments = type === 'booking_confirmation' ? await ticketAttachment(reg.registrationId) : [];
  await sendMail(reg.email, type, `${c.subject} – ${reg.registrationId}`, {
    title: c.title,
    paragraphs: [`Hello ${reg.fullName},`, c.text, ...(attachments.length ? [TICKET_ATTACHED] : [])],
    attachments,
    rows: [
      ['Registration ID', reg.registrationId],
      ['Registration status', reg.registrationStatus],
    ],
    button: { label: 'View my booking', url: bookingUrl(reg.registrationId, (reg as any).tokenEpoch ?? 0) },
  });
}

type Person = { registrationId: string; fullName: string; email: string };

export async function notifyRoom(reg: Person, roomName: string) {
  await sendMail(reg.email, 'room_assignment', `Room assignment – ${roomName}`, {
    title: 'You have a virtual room',
    paragraphs: [`Hello ${reg.fullName},`, 'You have been assigned to a leader-led room. Join from your private booking page; please do not share that link.'],
    rows: [['Room', roomName], ['Registration ID', reg.registrationId]],
    button: { label: 'Open my booking', url: bookingUrl(reg.registrationId, (reg as any).tokenEpoch ?? 0) },
  });
}

/** An email cannot know where it is read, so it quotes the event's time zone and UTC. */
export function inZone(date: Date, timeZone = 'Asia/Kolkata') {
  const format = (zone: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: zone }).format(date);
  const name = timeZone === 'Asia/Kolkata' ? 'IST' : timeZone;
  return `${format(timeZone)} ${name} (${format('UTC')} UTC)`;
}

export async function notifyEvent(type: 'event_reminder' | 'joining_instructions', reg: Person, roomName?: string) {
  const event = await getEvent();
  await sendMail(reg.email, type, type === 'event_reminder' ? `Reminder: ${event.name}` : `How to join ${event.name}`, {
    title: type === 'event_reminder' ? 'The summit is almost here' : 'Your joining instructions',
    paragraphs: [
      `Hello ${reg.fullName},`,
      'Open your private booking page and press "Join room". Please join 10 minutes early, use a stable connection, and keep your link private.',
    ],
    rows: [['Starts', inZone(event.startTime, event.timeZone)], ['Room', roomName ?? 'To be assigned'], ['Registration ID', reg.registrationId]],
    button: { label: 'Open my booking', url: bookingUrl(reg.registrationId, (reg as any).tokenEpoch ?? 0) },
  });
}

// Email is sent after the database commit and must never fail the request.
const pending = new Set<Promise<unknown>>();
export function queueMail(job: () => Promise<unknown>) {
  const p: Promise<unknown> = job()
    .catch((err) => console.error('Email job failed', err))
    .finally(() => pending.delete(p));
  pending.add(p);
  // On Vercel the function is otherwise frozen once the reply is sent. Does nothing elsewhere.
  waitUntil(p);
}
export const flushMail = () => Promise.all([...pending]);

interface GuestRoom { name: string; tableNumber: string; category: string; topic: string; description: string; startTime: Date; endTime: Date; capacity: number; accessType: string; moderatorName: string; status: string }

/** Tells an assigned guest about their room, with a personal link to enter it as host. */
export async function notifyGuestRoom(guest: { name: string; email: string }, room: GuestRoom, url: string) {
  const { timeZone } = await getEvent();
  return sendMail(guest.email, 'guest_room_invitation', `You are hosting: ${room.name}`, {
    title: 'You have been assigned to a virtual room',
    paragraphs: [
      `Hello ${guest.name},`,
      'Thank you for joining BEYOND – Virtual AI Summit 2027 as a guest. The organisers have assigned you to the room below. Use your personal link to enter the room as host once it opens.',
      ...(room.description ? [room.description] : []),
      `Your personal link: ${url}`,
      'This link is made for you. Please do not share it; anyone with it can enter the room as host.',
    ],
    rows: [
      ['Room', `${room.tableNumber ? `${room.tableNumber} · ` : ''}${room.name}`],
      ['Type', room.category === 'qa' ? 'Live Expert Q&A' : room.category === 'startup' ? 'Startup Room' : 'Expert & Investor Interaction'],
      ...(room.topic ? [['Topic', room.topic] as [string, string]] : []),
      ['Starts', inZone(room.startTime, timeZone)],
      ['Ends', inZone(room.endTime, timeZone)],
      ['Participants', `Up to ${room.capacity}`],
      ['Access', room.accessType === 'approval' ? 'Attendees need approval' : 'Open to registered attendees'],
      ...(room.moderatorName ? [['Moderator', room.moderatorName] as [string, string]] : []),
    ],
    button: { label: 'Join the room as host', url },
  });
}
