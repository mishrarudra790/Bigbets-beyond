import type { Request } from 'express';
import { EventSession } from '../models';
import { AppError, randomToken, sha256 } from '../utils';
import { categoryOf, deviceName, getSecurity, logSecurity } from './security';

export const ACTIVE_ELSEWHERE = 'Your ticket is currently active on another device. Please end your previous session to continue.';

/** Whether this attendee may be admitted on only one device at a time, by the Super Admin's per-category setting. */
export async function singleSessionApplies(reg: { ticketId: unknown }) {
  const [settings, category] = await Promise.all([getSecurity(), categoryOf(reg)]);
  return Boolean(settings.singleSession[category]);
}

const cutoff = async () => new Date(Date.now() - (await getSecurity()).heartbeatTtlSec * 1000);

/**
 * Admits this device, or refuses because another one holds the ticket.
 * The database allows only one ACTIVE session per ticket, so even if two devices ask at the same instant on different servers, only one wins.
 * A device that lost its connection and comes back with its own key is re-admitted as long as nobody else has taken the place.
 */
export async function acquire(reg: { _id: any }, req: Request, key = ''): Promise<{ key: string; resumed: boolean }> {
  const now = new Date();
  const keyHash = key ? sha256(key) : '';
  if (keyHash) {
    const live = await EventSession.findOneAndUpdate({ registrationId: reg._id, keyHash, status: 'active' }, { $set: { lastSeen: now } });
    if (live) return { key, resumed: true };
  }
  // Sessions that stopped sending heartbeats are over.
  await EventSession.updateMany({ registrationId: reg._id, status: 'active', lastSeen: { $lt: await cutoff() } }, { $set: { status: 'expired', endedAt: now, endReason: 'timeout' } });
  try {
    if (keyHash) {
      const back = await EventSession.findOneAndUpdate({ registrationId: reg._id, keyHash, status: { $in: ['expired'] } }, { $set: { status: 'active', lastSeen: now, endedAt: null, endReason: '' } });
      if (back) return { key, resumed: true };
    }
    const fresh = randomToken(24);
    await EventSession.create({ registrationId: reg._id, keyHash: sha256(fresh), device: deviceName(req), ip: req.ip ?? '', startedAt: now, lastSeen: now });
    return { key: fresh, resumed: false };
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
    await logSecurity('duplicate_admission', { req, reg, detail: { device: deviceName(req) } });
    throw new AppError(409, ACTIVE_ELSEWHERE, 'ACTIVE_ELSEWHERE');
  }
}

/** Does this key hold the ticket's active session right now? Also counts as a heartbeat. */
export async function holdsSession(reg: { _id: any }, key: string) {
  if (!key) return false;
  const r = await EventSession.findOneAndUpdate({ registrationId: reg._id, keyHash: sha256(key), status: 'active', lastSeen: { $gte: await cutoff() } }, { $set: { lastSeen: new Date() } });
  return Boolean(r);
}

/** Is another device currently admitted on this ticket? */
export async function activeElsewhere(reg: { _id: any }) {
  return Boolean(await EventSession.exists({ registrationId: reg._id, status: 'active', lastSeen: { $gte: await cutoff() } }));
}

export async function release(reg: { _id: any }, key: string, reason = 'logout') {
  if (!key) return false;
  const r = await EventSession.updateOne({ registrationId: reg._id, keyHash: sha256(key), status: 'active' }, { $set: { status: 'ended', endedAt: new Date(), endReason: reason } });
  return r.modifiedCount > 0;
}

/** Ends whatever session is active on the ticket (after the owner re-authenticated, or by an administrator). */
export async function endAll(reg: { _id: any }, reason: string) {
  const r = await EventSession.updateMany({ registrationId: reg._id, status: 'active' }, { $set: { status: 'ended', endedAt: new Date(), endReason: reason } });
  return r.modifiedCount;
}
