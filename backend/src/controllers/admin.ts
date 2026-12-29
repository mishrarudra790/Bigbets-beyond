import bcrypt from 'bcrypt';
import ExcelJS from 'exceljs';
import { Admin, AuditLog, ConsentRecord, ContactMessage, EmailLog, Registration, Room, Ticket } from '../models';
import { audit } from '../middleware';
import { broadcast } from '../services/scheduler';
import { AppError, handler, notFound, ok } from '../utils';
import { BCRYPT_ROUNDS } from './auth';

const countBy = (field: string, match: object = {}) =>
  Registration.aggregate<{ _id: any; count: number }>([{ $match: match }, { $group: { _id: field, count: { $sum: 1 } } }, { $sort: { count: -1 } }]);

const activeMatch = { registrationStatus: { $in: ['pending', 'approved'] } };

async function roomCounts() {
  const rooms = await Room.find().sort({ name: 1 });
  return rooms.map((r) => ({ id: r.id, name: r.name, capacity: r.capacity, occupancy: r.assignedParticipants.length }));
}

export const dashboard = handler(async (_req, res) => {
  const [total, byStatus, tickets, rooms, countries] = await Promise.all([
    Registration.countDocuments(),
    countBy('$registrationStatus'),
    Ticket.find().sort({ order: 1 }),
    roomCounts(),
    countBy('$country', activeMatch),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  ok(res, {
    totalRegistrations: total,
    approved: status.approved ?? 0,
    pending: status.pending ?? 0,
    rejected: status.rejected ?? 0,
    availableSeats: tickets.reduce((n, t) => n + t.available, 0),
    tickets: tickets.map((t) => ({ name: t.name, capacity: t.capacity, available: t.available })),
    rooms,
    countries: countries.map((c) => ({ country: c._id, count: c.count })),
  });
});

/** Cells beginning with these characters are executed as formulas by spreadsheets. */
const safeCell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : String(v ?? '');
  return typeof v === 'number' ? v : /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

type Table = { columns: string[]; rows: unknown[][] };

async function buildReport(type: string): Promise<Table> {
  if (type === 'registrations') {
    const regs = await Registration.find().sort({ createdAt: 1 }).populate<{ ticketId: any }>('ticketId', 'name').populate<{ roomId: any }>('roomId', 'name');
    return {
      columns: ['Registration ID', 'Name', 'Email', 'Mobile', 'Country', 'Organization', 'Designation', 'Category', 'LinkedIn', 'Ticket', 'Room', 'Registration status', 'Created'],
      rows: regs.map((r) => [r.registrationId, r.fullName, r.email, r.mobile, r.country, r.organization, r.designation, r.category, r.linkedin, r.ticketId?.name, r.roomId?.name, r.registrationStatus, r.createdAt]),
    };
  }
  if (type === 'consents') {
    const records = await ConsentRecord.find().sort({ acceptedAt: 1 });
    return {
      columns: ['User ID', 'Registration ID', 'Email', 'Terms version', 'Privacy version', 'Communication consent', 'Recording consent', 'Action', 'Accepted at (UTC)', 'IP address', 'Browser'],
      rows: records.map((c) => [String(c.userId), c.registrationId, c.email, c.termsVersion, c.privacyVersion, c.communicationConsent ? 'yes' : 'no', c.recordingConsent ? 'yes' : 'no', c.action, c.acceptedAt, c.ip, c.userAgent]),
    };
  }
  if (type === 'countries') {
    return { columns: ['Country', 'Registrations'], rows: (await countBy('$country', activeMatch)).map((c) => [c._id, c.count]) };
  }
  if (type === 'rooms') {
    return { columns: ['Room', 'Participants', 'Capacity'], rows: (await roomCounts()).map((r) => [r.name, r.occupancy, r.capacity]) };
  }
  throw new AppError(400, 'Unknown report type', 'BAD_REQUEST');
}

export const reports = handler(async (req, res) => {
  const type = String(req.query.type ?? 'registrations');
  const format = String(req.query.format ?? 'json');
  const table = await buildReport(type);
  if (format === 'json') return ok(res, table);
  await audit(req, 'report.export', type, { format });

  const rows = table.rows.map((r) => r.map(safeCell));
  const filename = `summit-${type}-${new Date().toISOString().slice(0, 10)}`;
  if (format === 'csv') {
    const line = (cells: unknown[]) => cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
    res.attachment(`${filename}.csv`).type('text/csv; charset=utf-8').send('﻿' + [table.columns, ...rows].map(line).join('\r\n'));
    return;
  }
  if (format === 'xlsx') {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(type);
    sheet.addRow(table.columns).font = { bold: true };
    sheet.addRows(rows);
    sheet.columns.forEach((c) => (c.width = 22));
    res.attachment(`${filename}.xlsx`);
    await book.xlsx.write(res);
    res.end();
    return;
  }
  throw new AppError(400, 'Format must be json, csv or xlsx', 'BAD_REQUEST');
});

export const activity = handler(async (_req, res) => {
  const [audits, emails, messages] = await Promise.all([
    AuditLog.find().sort({ createdAt: -1 }).limit(100),
    EmailLog.find().sort({ createdAt: -1 }).limit(100),
    ContactMessage.find().sort({ createdAt: -1 }).limit(100),
  ]);
  ok(res, { audits, emails, messages });
});

/** Saves the answer the asker sees on the website. Sending it again replaces the earlier answer. */
export const replyToMessage = handler(async (req, res) => {
  const msg = await ContactMessage.findByIdAndUpdate(req.params.id, { reply: req.body.reply, repliedAt: new Date() }, { new: true });
  if (!msg) throw notFound('Message');
  await audit(req, 'contact.reply', msg.id);
  ok(res, msg);
});

export const sendBroadcast = handler(async (req, res) => {
  const count = await broadcast(req.body.type);
  await audit(req, 'email.broadcast', req.body.type, { count });
  ok(res, { count });
});

/** Only a signed-in superadmin can create admins; there is no public sign-up. */
export const createAdmin = handler(async (req, res) => {
  const { password, ...data } = req.body;
  const admin = await Admin.create({ ...data, passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) });
  await audit(req, 'admin.create', admin.email, { role: admin.role });
  ok(res, { id: admin.id, name: admin.name, email: admin.email, role: admin.role }, 201);
});
