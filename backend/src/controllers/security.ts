import bcrypt from 'bcrypt';
import ExcelJS from 'exceljs';
import { isValidObjectId } from 'mongoose';
import { EventSession, Registration, SECURITY_EVENTS, SecurityEvent, Ticket } from '../models';
import { audit } from '../middleware';
import { findAttendee } from '../services/access';
import { ACTIVE_ELSEWHERE, acquire, activeElsewhere, endAll, holdsSession, release, singleSessionApplies } from '../services/eventSession';
import { CATEGORIES, categoryOf, ensureTicketCode, findByTicket, getSecurity, logSecurity, saveSecurity } from '../services/security';
import { AppError, escapeRegex, handler, notFound, ok } from '../utils';
import { ticketSettings } from '../services/ticketDesign';
import type { Tier } from '../services/passes';

const NO_ACCOUNT_HASH = bcrypt.hashSync('no-such-participant', 10);

async function attendee(req: any) {
  const reg = await findAttendee(req);
  if (!reg) throw new AppError(401, 'Please log in to continue', 'UNAUTHENTICATED');
  if ((reg.ticketStatus ?? 'active') !== 'active') throw new AppError(403, 'Your ticket has been suspended or revoked. Please contact the organisers.', 'TICKET_SUSPENDED');
  return reg;
}

// ---------- The attendee's own admission session ----------
/** Starts, or resumes after a dropped connection, this device's admission. */
export const startSession = handler(async (req, res) => {
  const reg = await attendee(req);
  if (!(await singleSessionApplies(reg))) return ok(res, { required: false, key: '' });
  const { key, resumed } = await acquire(reg, req, String(req.body?.sessionKey ?? ''));
  res.set('X-Event-Session', key);
  ok(res, { required: true, key, resumed, ttlSec: (await getSecurity()).heartbeatTtlSec });
});

/** A heartbeat every 30 seconds or so. When they stop, the session expires and the ticket can be used elsewhere. */
export const heartbeat = handler(async (req, res) => {
  const reg = await attendee(req);
  if (!(await holdsSession(reg, String(req.body?.key ?? '')))) {
    throw new AppError(409, 'Your session has ended. Please rejoin the event.', 'SESSION_ENDED');
  }
  ok(res, { alive: true, ttlSec: (await getSecurity()).heartbeatTtlSec });
});

export const leaveSession = handler(async (req, res) => {
  const reg = await findAttendee(req);
  if (reg) await release(reg, String(req.body?.key ?? ''), 'logout');
  ok(res, { left: true });
});

export const sessionStatus = handler(async (req, res) => {
  const reg = await attendee(req);
  const applies = await singleSessionApplies(reg);
  const mine = applies ? await holdsSession(reg, String(req.query.key ?? '')) : true;
  ok(res, { applies, mine, activeElsewhere: applies && !mine && (await activeElsewhere(reg)) });
});

/** Ends the session on the other device, but only after the owner proves who they are again with their password. */
export const takeover = handler(async (req, res) => {
  const reg = await attendee(req);
  const full = await Registration.findById(reg._id).select('+passwordHash');
  if (!(await bcrypt.compare(String(req.body?.password ?? ''), full?.passwordHash ?? NO_ACCOUNT_HASH))) {
    await logSecurity('login_failed', { req, reg, email: reg.email, detail: { during: 'session-takeover' } });
    throw new AppError(401, 'Incorrect password', 'INVALID_CREDENTIALS');
  }
  const ended = await endAll(reg, 'takeover');
  await logSecurity('session_takeover', { req, reg, detail: { ended } });
  const { key } = await acquire(reg, req, '');
  res.set('X-Event-Session', key);
  ok(res, { key, ended });
});

// ---------- Ticket checks ----------
/** A signed-in attendee checks a ticket ID or QR. Only their own ticket passes: a copy of someone else's is refused and recorded. */
export const checkTicket = handler(async (req, res) => {
  const reg = await attendee(req);
  const found = await findByTicket(String(req.body.code));
  if (!found) {
    await logSecurity('invalid_qr', { req, reg, detail: { input: String(req.body.code).slice(0, 40) } });
    throw new AppError(404, 'This ticket code is not valid.', 'INVALID_TICKET');
  }
  if (String(found.reg._id) !== String(reg._id)) {
    await logSecurity('copied_ticket', { req, reg, detail: { ticket: found.reg.ticketCode, via: found.via } });
    throw new AppError(403, 'Access denied. This ticket is linked to another registered account.', 'TICKET_NOT_YOURS');
  }
  ok(res, { owner: true, status: found.reg.ticketStatus ?? 'active', category: await categoryOf(found.reg) });
});

/** For anyone scanning a QR code: it says only whether the ticket exists, its category and status. No name, no email. */
export const publicVerify = handler(async (req, res) => {
  const found = await findByTicket(String(req.query.t ?? ''));
  if (!found) {
    await logSecurity('invalid_qr', { req, detail: { input: String(req.query.t ?? '').slice(0, 40) } });
    return ok(res, { valid: false });
  }
  ok(res, { valid: (found.reg.ticketStatus ?? 'active') === 'active' && found.reg.registrationStatus === 'approved', category: await categoryOf(found.reg), status: found.reg.ticketStatus ?? 'active' });
});

/**
 * What someone sees after scanning an attendee's QR code with their phone: that person's name, as an invitation.
 * Only a genuine, current QR code of a confirmed ticket in good standing gives a name; nothing else about the person is sent.
 */
export const inviteFromQr = handler(async (req, res) => {
  const found = await findByTicket(String(req.query.t ?? ''));
  const ok_ = found && found.via === 'qr' && found.reg.registrationStatus === 'approved' && (found.reg.ticketStatus ?? 'active') === 'active';
  if (!ok_) return ok(res, { name: '' });
  const settings = await ticketSettings();
  ok(res, { name: found.reg.fullName, ticket: settings.tiers[(await categoryOf(found.reg)) as Tier].label });
});

/** An administrator checks a ticket: who owns it, its status, and whether it is in use right now. */
export const adminVerify = handler(async (req, res) => {
  const found = await findByTicket(String(req.body.code));
  if (!found) {
    await logSecurity('invalid_qr', { req, detail: { input: String(req.body.code).slice(0, 40), by: 'admin' } });
    throw new AppError(404, 'No ticket matches this code. It may be forged, outdated or mistyped.', 'INVALID_TICKET');
  }
  const r = found.reg;
  const cutoff = new Date(Date.now() - (await getSecurity()).heartbeatTtlSec * 1000);
  ok(res, {
    ticketCode: r.ticketCode, via: found.via, name: r.fullName, email: r.email, category: await categoryOf(r), registrationStatus: r.registrationStatus,
    ticketStatus: r.ticketStatus ?? 'active', emailVerified: Boolean(r.emailVerifiedAt), registeredAt: r.createdAt,
    activeNow: Boolean(await EventSession.exists({ registrationId: r._id, status: 'active', lastSeen: { $gte: cutoff } })),
    valid: r.registrationStatus === 'approved' && (r.ticketStatus ?? 'active') === 'active',
  });
});

// ---------- Administrators ----------
const rx = (s: string) => new RegExp(escapeRegex(s), 'i');

export const overview = handler(async (_req, res) => {
  const settings = await getSecurity();
  const now = Date.now();
  const cutoff = new Date(now - settings.heartbeatTtlSec * 1000);
  const day = new Date(now - 86400_000);
  const [tickets, perTicket, paid, verified, total, activeNow, joined, events, byStatus] = await Promise.all([
    Ticket.find().select('tier price').lean(),
    Registration.aggregate([{ $match: { active: true } }, { $group: { _id: '$ticketId', n: { $sum: 1 } } }]),
    Registration.countDocuments({ 'payment.status': 'paid' }),
    Registration.countDocuments({ active: true, emailVerifiedAt: { $ne: null } }),
    Registration.countDocuments({ active: true }),
    EventSession.countDocuments({ status: 'active', lastSeen: { $gte: cutoff } }),
    EventSession.distinct('registrationId'),
    SecurityEvent.aggregate([{ $group: { _id: '$type', total: { $sum: 1 }, last24h: { $sum: { $cond: [{ $gte: ['$createdAt', day] }, 1, 0] } } } }]),
    Registration.aggregate([{ $group: { _id: '$ticketStatus', n: { $sum: 1 } } }]),
  ]);
  const cat = new Map(tickets.map((t) => [String(t._id), (t.tier as string | undefined) ?? ((t.price ?? 0) > 0 ? 'main-stage' : 'free')]));
  const byCategory: Record<string, number> = {};
  for (const r of perTicket) byCategory[cat.get(String(r._id)) ?? 'free'] = (byCategory[cat.get(String(r._id)) ?? 'free'] ?? 0) + r.n;
  const ev = (t: string) => events.find((e) => e._id === t) ?? { total: 0, last24h: 0 };
  const status = (s: string) => byStatus.find((x) => x._id === s)?.n ?? 0;
  const suspiciousTypes = ['login_locked', 'copied_ticket', 'invalid_qr', 'payment_invalid', 'duplicate_registration'];
  ok(res, {
    totalRegistered: total, verified, freeEntry: byCategory.free ?? 0, paid, byCategory,
    activeNow, uniqueJoined: joined.length,
    blockedDuplicateSessions: ev('duplicate_admission').total, blockedDuplicateSessions24h: ev('duplicate_admission').last24h,
    revoked: status('revoked'), suspended: status('suspended'),
    suspiciousAttempts: suspiciousTypes.reduce((n, t) => n + ev(t).total, 0), suspiciousAttempts24h: suspiciousTypes.reduce((n, t) => n + ev(t).last24h, 0),
    failedLogins24h: ev('login_failed').last24h,
    settings,
  });
});

export const attendees = handler(async (req, res) => {
  const { search = '', status = '', page = 1, limit = 20 } = req.query as any;
  const filter: Record<string, unknown> = {};
  if (search) filter.$or = [{ fullName: rx(search) }, { email: rx(search) }, { registrationId: rx(search) }, { ticketCode: rx(search) }];
  if (status) filter.ticketStatus = status;
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const [rows, count] = await Promise.all([Registration.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l), Registration.countDocuments(filter)]);
  const cutoff = new Date(Date.now() - (await getSecurity()).heartbeatTtlSec * 1000);
  const sessions = await EventSession.find({ registrationId: { $in: rows.map((r) => r._id) }, status: 'active', lastSeen: { $gte: cutoff } }).select('registrationId device').lean();
  const live = new Map(sessions.map((s) => [String(s.registrationId), s.device]));
  const out = [];
  for (const r of rows) {
    await ensureTicketCode(r);
    out.push({
      _id: r._id, registrationId: r.registrationId, ticketCode: r.ticketCode ?? '', name: r.fullName, email: r.email, category: await categoryOf(r),
      registrationStatus: r.registrationStatus, payment: r.payment?.status ?? 'not_required', ticketStatus: r.ticketStatus ?? 'active', ticketStatusNote: r.ticketStatusNote ?? '',
      emailVerified: Boolean(r.emailVerifiedAt), activeNow: live.has(String(r._id)), device: live.get(String(r._id)) ?? '', lastLoginAt: r.lastLoginAt, registeredAt: r.createdAt,
    });
  }
  ok(res, out, 200, { total: count, page: p, pages: Math.max(1, Math.ceil(count / l)) });
});

export const attendeeAction = handler(async (req, res) => {
  const { action, note = '' } = req.body as { action: string; note?: string };
  const reg = isValidObjectId(req.params.id) ? await Registration.findById(req.params.id) : null;
  if (!reg) throw notFound('Registration');
  const stamp = { ticketStatusNote: note, ticketStatusAt: new Date() };
  let ended = 0;
  if (action === 'suspend' || action === 'revoke') {
    reg.set({ ticketStatus: action === 'suspend' ? 'suspended' : 'revoked', ...stamp });
    ended = await endAll(reg, 'admin');
    await logSecurity(action === 'suspend' ? 'ticket_suspended' : 'ticket_revoked', { req, reg, email: reg.email, detail: { by: req.admin?.email, note } });
  } else if (action === 'restore') {
    reg.set({ ticketStatus: 'active', ...stamp });
    await logSecurity('ticket_restored', { req, reg, email: reg.email, detail: { by: req.admin?.email, note } });
  } else if (action === 'terminate-sessions') {
    ended = await endAll(reg, 'admin');
    await logSecurity('session_terminated', { req, reg, email: reg.email, detail: { by: req.admin?.email, ended } });
  } else if (action === 'verify-email') {
    reg.set({ emailVerifiedAt: new Date() });
    await logSecurity('email_verified', { req, reg, email: reg.email, detail: { by: req.admin?.email } });
  } else if (action === 'regenerate-qr') {
    reg.qrVersion = (reg.qrVersion ?? 0) + 1;
  } else if (action === 'sign-out-everywhere') {
    reg.tokenEpoch = (reg.tokenEpoch ?? 0) + 1;
    ended = await endAll(reg, 'admin');
  } else {
    throw new AppError(400, 'Unknown action', 'BAD_REQUEST');
  }
  await reg.save();
  await audit(req, `security.${action}`, reg.registrationId, { note });
  ok(res, { ticketStatus: reg.ticketStatus ?? 'active', emailVerified: Boolean(reg.emailVerifiedAt), endedSessions: ended });
});

export const sessions = handler(async (_req, res) => {
  const settings = await getSecurity();
  const cutoff = new Date(Date.now() - settings.heartbeatTtlSec * 1000);
  const rows = await EventSession.find({ $or: [{ status: 'active', lastSeen: { $gte: cutoff } }, { endedAt: { $gte: new Date(Date.now() - 3600_000) } }] }).sort({ lastSeen: -1 }).limit(200).lean();
  const regs = await Registration.find({ _id: { $in: rows.map((r) => r.registrationId) } }).select('fullName email ticketCode').lean();
  const by = new Map(regs.map((r) => [String(r._id), r]));
  ok(res, rows.map((s) => ({ _id: s._id, name: by.get(String(s.registrationId))?.fullName ?? '', email: by.get(String(s.registrationId))?.email ?? '', ticketCode: by.get(String(s.registrationId))?.ticketCode ?? '', device: s.device, ip: s.ip, startedAt: s.startedAt, lastSeen: s.lastSeen, status: s.status === 'active' && s.lastSeen < cutoff ? 'expired' : s.status, endReason: s.endReason })));
});

export const terminateSession = handler(async (req, res) => {
  const s = isValidObjectId(req.params.id) ? await EventSession.findOneAndUpdate({ _id: req.params.id, status: 'active' }, { $set: { status: 'ended', endedAt: new Date(), endReason: 'admin' } }, { new: true }) : null;
  if (!s) throw notFound('Active session');
  await logSecurity('session_terminated', { req, reg: { _id: s.registrationId }, detail: { by: req.admin?.email } });
  await audit(req, 'security.terminate-session', String(s._id));
  ok(res, { ended: true });
});

export const events = handler(async (req, res) => {
  const { type = '', page = 1 } = req.query as any;
  const filter: Record<string, unknown> = SECURITY_EVENTS.includes(type) ? { type } : {};
  const p = Math.max(1, Number(page) || 1);
  const [rows, total] = await Promise.all([SecurityEvent.find(filter).sort({ createdAt: -1 }).skip((p - 1) * 50).limit(50).lean(), SecurityEvent.countDocuments(filter)]);
  const regs = await Registration.find({ _id: { $in: rows.map((r) => r.registrationId).filter(Boolean) } }).select('fullName email ticketCode').lean();
  const by = new Map(regs.map((r) => [String(r._id), r]));
  ok(res, rows.map((e) => ({ _id: e._id, type: e.type, at: e.createdAt, ip: e.ip, userAgent: e.userAgent, email: e.email || by.get(String(e.registrationId))?.email || '', name: by.get(String(e.registrationId))?.fullName ?? '', ticketCode: by.get(String(e.registrationId))?.ticketCode ?? '', detail: e.detail })), 200, { total, page: p, pages: Math.max(1, Math.ceil(total / 50)) });
});

export const getSettings = handler(async (_req, res) => ok(res, { ...(await getSecurity()), categories: CATEGORIES }));
export const putSettings = handler(async (req, res) => {
  const before = await getSecurity();
  await saveSecurity(req.body);
  await logSecurity('settings_changed', { req, detail: { by: req.admin?.email, before: { singleSession: before.singleSession, requireEmailVerification: before.requireEmailVerification }, after: { singleSession: req.body.singleSession, requireEmailVerification: req.body.requireEmailVerification } } });
  await audit(req, 'security.settings', 'security', req.body);
  ok(res, { ...(await getSecurity()), categories: CATEGORIES });
});

const safeCell = (v: unknown) => (typeof v === 'number' ? v : /^[=+\-@\t\r]/.test(String(v ?? '')) ? `'${v}` : String(v ?? ''));

/** The attendance report: every registration, its ticket, and when it was first and last admitted. */
export const attendanceReport = handler(async (req, res) => {
  const [regs, sess] = await Promise.all([
    Registration.find().sort({ createdAt: 1 }),
    EventSession.aggregate([{ $group: { _id: '$registrationId', first: { $min: '$startedAt' }, last: { $max: '$lastSeen' }, times: { $sum: 1 } } }]),
  ]);
  const by = new Map(sess.map((s) => [String(s._id), s]));
  const columns = ['Ticket ID', 'Registration ID', 'Name', 'Email', 'Category', 'Registration status', 'Payment', 'Ticket status', 'Email verified', 'Registered at', 'First admitted', 'Last seen', 'Times admitted'];
  const rows: unknown[][] = [];
  for (const r of regs) {
    await ensureTicketCode(r);
    const s = by.get(String(r._id));
    rows.push([r.ticketCode ?? '', r.registrationId, r.fullName, r.email, await categoryOf(r), r.registrationStatus, r.payment?.status ?? 'not_required', r.ticketStatus ?? 'active', r.emailVerifiedAt ? 'yes' : 'no', r.createdAt?.toISOString() ?? '', s?.first?.toISOString?.() ?? '', s?.last?.toISOString?.() ?? '', s?.times ?? 0]);
  }
  await audit(req, 'security.report', 'attendance', { format: req.query.format });
  const name = `beyond-attendance-${new Date().toISOString().slice(0, 10)}`;
  const safe = rows.map((r) => r.map(safeCell));
  if (req.query.format === 'csv') {
    const line = (cells: unknown[]) => cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
    res.attachment(`${name}.csv`).type('text/csv; charset=utf-8').send('﻿' + [columns, ...safe].map(line).join('\r\n'));
    return;
  }
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Attendance');
  sheet.addRow(columns).font = { bold: true };
  sheet.addRows(safe);
  sheet.columns.forEach((c) => (c.width = 24));
  res.attachment(`${name}.xlsx`);
  await book.xlsx.write(res);
  res.end();
});
