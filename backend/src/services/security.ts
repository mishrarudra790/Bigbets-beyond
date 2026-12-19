import crypto from 'crypto';
import type { Request } from 'express';
import { env } from '../config/env';
import { Registration, SecurityEvent, SiteConfig, Ticket } from '../models';
import { AppError, accessToken, hmac, safeEqual } from '../utils';

// ---------- Settings the Super Admin controls ----------
export interface SecuritySettings {
  /** Which ticket categories may be admitted to the event on only one device at a time. */
  singleSession: Record<string, boolean>;
  requireEmailVerification: boolean;
  heartbeatTtlSec: number;
}
export const CATEGORIES = ['free', 'main-stage', 'exhibitor', 'platinum', 'diamond'] as const;
export const SECURITY_DEFAULTS: SecuritySettings = {
  singleSession: { free: true, 'main-stage': false, exhibitor: false, platinum: false, diamond: false },
  requireEmailVerification: false,
  heartbeatTtlSec: 90,
};

export async function getSecurity(): Promise<SecuritySettings> {
  const saved = (await SiteConfig.findOne({ key: 'security' }))?.published as Partial<SecuritySettings> | undefined;
  return { ...SECURITY_DEFAULTS, ...(saved ?? {}), singleSession: { ...SECURITY_DEFAULTS.singleSession, ...(saved?.singleSession ?? {}) } };
}
export async function saveSecurity(s: SecuritySettings) {
  await SiteConfig.updateOne({ key: 'security' }, { published: s, publishedAt: new Date() }, { upsert: true });
}

// ---------- The security log ----------
const ipOf = (req?: Request) => req?.ip ?? '';
/** Records something the organisers may need to see. Never throws: logging must not break a request. */
export async function logSecurity(type: (typeof import('../models'))['SECURITY_EVENTS'][number], ctx: { req?: Request; reg?: { _id: unknown } | null; email?: string; detail?: unknown } = {}) {
  try {
    await SecurityEvent.create({ type, registrationId: ctx.reg?._id ?? null, email: ctx.email ?? '', ip: ipOf(ctx.req), userAgent: (ctx.req?.get('user-agent') ?? '').slice(0, 200), detail: ctx.detail });
  } catch (err) {
    console.error('Security log failed', err);
  }
}

// ---------- Ticket IDs ----------
export const CATEGORY_CODE: Record<string, string> = { free: 'FREE', 'main-stage': 'MAIN', exhibitor: 'EXPO', platinum: 'PLAT', diamond: 'DIAM' };
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0, O, 1, I or L, which are easy to misread
export const randomTicketId = (n = 8) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
export const TICKET_CODE = /^BYD27-(FREE|MAIN|EXPO|PLAT|DIAM)-[A-Z2-9]{8}$/;

/** free, main-stage, exhibitor, platinum or diamond. Older tickets without a pass tier count as free when they cost nothing. */
export async function categoryOf(reg: { ticketId: unknown }) {
  const t = await Ticket.findById(reg.ticketId).select('tier price').lean();
  return (t?.tier as string | undefined) ?? ((t?.price ?? 0) > 0 ? 'main-stage' : 'free');
}

/**
 * Gives a confirmed booking its ticket ID. Free tickets are confirmed on registration; paid ones only after the payment is verified,
 * so a paid ticket never has an ID before then. If the pass is upgraded the ID is reissued for the new category and old QR codes stop working.
 */
export async function ensureTicketCode(reg: any): Promise<string | null> {
  if (reg.registrationStatus !== 'approved') return null;
  const category = await categoryOf(reg);
  const prefix = CATEGORY_CODE[category] ?? 'FREE';
  if (reg.ticketCode && reg.ticketCode.split('-')[1] === prefix) return reg.ticketCode;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `BYD27-${prefix}-${randomTicketId()}`;
    try {
      // The unique index is the real guarantee; a clash simply tries a new random ID.
      await Registration.updateOne({ _id: reg._id }, { $set: { ticketCode: code }, ...(reg.ticketCode ? { $inc: { qrVersion: 1 } } : {}) });
      reg.ticketCode = code;
      reg.qrVersion = (await Registration.findById(reg._id).select('qrVersion').lean())?.qrVersion ?? 0;
      return code;
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }
  throw new AppError(500, 'Could not issue a ticket ID. Please try again.', 'TICKET_ID_FAILED');
}

// ---------- QR codes ----------
const qrSig = (code: string, version: number) => crypto.createHmac('sha256', env.LINK_SECRET).update(`qr:${code}:${version}`).digest('base64url').slice(0, 22);
/** Signed and opaque: it carries the ticket ID and a signature, and nothing about the person. Scanning it proves nothing by itself. */
export const qrToken = (reg: { ticketCode?: string | null; qrVersion?: number | null }) => (reg.ticketCode ? `BYD27.${reg.ticketCode}.${reg.qrVersion ?? 0}.${qrSig(reg.ticketCode, reg.qrVersion ?? 0)}` : '');

/** The registration a QR token or ticket ID points to, or null when it is forged, outdated or unknown. */
export async function findByTicket(input: string): Promise<{ reg: any; via: 'qr' | 'code' } | null> {
  let value = input.trim();
  // A scanned QR is a link to the invitation page; the signed token is its `t` parameter.
  if (/^https?:\/\//i.test(value)) {
    try { value = new URL(value).searchParams.get('t') ?? ''; } catch { return null; }
  }
  let code = value;
  let via: 'qr' | 'code' = 'code';
  if (value.startsWith('BYD27.')) {
    const [, c, v, sig] = value.split('.');
    if (!c || !sig || !safeEqual(sig, qrSig(c, Number(v) || 0))) return null;
    code = c;
    via = 'qr';
    const reg = await Registration.findOne({ ticketCode: code });
    return reg && (reg.qrVersion ?? 0) === (Number(v) || 0) ? { reg, via } : null;
  }
  if (!TICKET_CODE.test(code)) return null;
  const reg = await Registration.findOne({ ticketCode: code });
  return reg ? { reg, via } : null;
}

// ---------- Participant tokens ----------
const SESSION_DAYS = 14;
/** A signed login token that expires and is cancelled when the account's epoch is raised (password reset, "sign out everywhere"). */
export function sessionToken(reg: { registrationId: string; tokenEpoch?: number }) {
  const payload = Buffer.from(JSON.stringify({ r: reg.registrationId, e: reg.tokenEpoch ?? 0, x: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 })).toString('base64url');
  return `s1.${payload}.${hmac(env.LINK_SECRET, `session:${payload}`)}`;
}

/** Accepts a login token (expires) or the private link from an email (until the epoch is raised). */
export function tokenValid(registrationId: string, token: string, epoch = 0) {
  if (!token) return false;
  if (token.startsWith('s1.')) {
    const [, payload, sig] = token.split('.');
    if (!payload || !sig || !safeEqual(sig, hmac(env.LINK_SECRET, `session:${payload}`))) return false;
    try {
      const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return p.r === registrationId && p.e === epoch && p.x > Date.now() / 1000;
    } catch {
      return false;
    }
  }
  return safeEqual(token, accessToken(registrationId, epoch));
}

/** True when the request's token belongs to this registration right now. */
export async function verifyParticipant(registrationId: string, token: string) {
  if (!registrationId || !token) return false;
  const reg = await Registration.findOne({ registrationId }).select('tokenEpoch').lean();
  return Boolean(reg) && tokenValid(registrationId, token, reg!.tokenEpoch ?? 0);
}

export const deviceName = (req: Request) => (req.get('user-agent') ?? 'Unknown device').slice(0, 120);

/** One mailbox, one account: Gmail dots and +tags (and +tags elsewhere) do not make a new address. */
export function normalizeEmail(email: string) {
  const [local = '', domain = ''] = email.toLowerCase().trim().split('@');
  if (!domain) return email.toLowerCase().trim();
  const base = local.split('+')[0];
  return domain === 'gmail.com' || domain === 'googlemail.com' ? `${base.replace(/\./g, '')}@gmail.com` : `${base}@${domain}`;
}
export const ALREADY_REGISTERED = 'This email is already registered for BEYOND 2027. Please log in to access your existing ticket.';

/**
 * Safe migration for bookings made before ticket IDs existed: every confirmed booking without one gets an ID, in small batches.
 * Nothing is deleted or changed except adding the new field, and running it again does nothing. (Opening a booking also does this on demand.)
 */
export async function backfillTicketCodes(limit = 500) {
  const rows = await Registration.find({ registrationStatus: 'approved', ticketCode: { $exists: false } }).limit(limit);
  for (const r of rows) await ensureTicketCode(r);
  return rows.length;
}
