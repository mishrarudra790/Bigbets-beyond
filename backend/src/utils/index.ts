import crypto from 'crypto';
import mongoose, { ClientSession } from 'mongoose';
import type { NextFunction, Request, Response, RequestHandler } from 'express';
import { env } from '../config/env';

export class AppError extends Error {
  constructor(public status: number, message: string, public code = 'ERROR', public details?: unknown) {
    super(message);
  }
}
export const notFound = (what = 'Resource') => new AppError(404, `${what} not found`, 'NOT_FOUND');

export const ok = (res: Response, data: unknown, status = 200, meta?: object) => {
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
};

export const handler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler => (req, res, next) => {
  fn(req, res, next).catch(next);
};

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const hmac = (secret: string, data: string | Buffer) => crypto.createHmac('sha256', secret).update(data).digest('hex');
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const clientUrls = env.CLIENT_URL.split(',').map((s) => s.trim().replace(/\/$/, ''));

// A participant's private access key, derived so that emails can regenerate the link at any time.
// The epoch is 0 for every account that has never had its sessions revoked, so earlier links keep working until then.
export const accessToken = (registrationId: string, epoch = 0) => hmac(env.LINK_SECRET, epoch ? `registration:${registrationId}:${epoch}` : `registration:${registrationId}`);
// The token travels in the URL fragment, which browsers never send to servers or put in referrers.
export const bookingUrl = (registrationId: string, epoch = 0) => `${clientUrls[0]}/booking/${registrationId}#token=${accessToken(registrationId, epoch)}`;
/** Personal key for a guest to enter one room. It stops working if another guest is assigned. */
export const guestRoomToken = (roomId: string, guestId: string) => hmac(env.LINK_SECRET, `guest-room:${roomId}:${guestId}`);
export const guestRoomUrl = (roomId: string, guestId: string) => `${clientUrls[0]}/guest/room/${roomId}#token=${guestRoomToken(roomId, guestId)}`;
export const newRegistrationId = () => `VAIS27-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

// withTransaction retries transient write conflicts, which is what serialises competing seat bookings.
export async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
