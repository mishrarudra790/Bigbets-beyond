import bcrypt from 'bcrypt';
import ExcelJS from 'exceljs';
import { Admin, AuditLog, ContactMessage, EmailLog, Payment, Registration, Room, Ticket } from '../models';
import { audit } from '../middleware';
import { expireHolds, PAID_OK } from '../services/booking';
import { broadcast } from '../services/scheduler';
import { AppError, handler, ok } from '../utils';
import { BCRYPT_ROUNDS } from './auth';

const countBy = (field: string, match: object = {}) =>
  Registration.aggregate<{ _id: any; count: number }>([{ $match: match }, { $group: { _id: field, count: { $sum: 1 } } }, { $sort: { count: -1 } }]);

const activeMatch = { registrationStatus: { $in: ['pending', 'approved'] } };

async function roomCounts() {
  const rooms = await Room.find().sort({ name: 1 });
  return rooms.map((r) => ({ id: r.id, name: r.name, capacity: r.capacity, occupancy: r.assignedParticipants.length }));
}

export const dashboard = handler(async (_req, res) => {
  await expireHolds();
  const [total, byStatus, confirmed, paid, revenue, tickets, rooms, countries] = await Promise.all([
    Registration.countDocuments(),
    countBy('$registrationStatus'),
    Registration.countDocuments({ registrationStatus: 'approved', paymentStatus: { $in: PAID_OK } }),
    Registration.countDocuments({ paymentStatus: { $in: ['paid', 'partially_refunded'] } }),
    // Net revenue per currency: money received minus money returned.
    Payment.aggregate<{ _id: string; total: number }>([
      { $match: { status: { $in: ['successful', 'partially_refunded', 'refunded'] } } },
      { $group: { _id: '$currency', total: { $sum: { $subtract: ['$amount', '$refundedAmount'] } } } },
    ]),
    Ticket.find().sort({ order: 1 }),
    roomCounts(),
    countBy('$country', activeMatch),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  ok(res, {
    totalRegistrations: total,
    approved: status.approved ?? 0,
    pending: status.pending ?? 0,
    awaitingPayment: status.pending_payment ?? 0,
    rejected: status.rejected ?? 0,
    confirmedBookings: confirmed,
    paidBookings: paid,
    revenue: revenue.map((r) => ({ currency: r._id, amount: r.total })),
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
      columns: ['Registration ID', 'Name', 'Email', 'Mobile', 'Country', 'Organization', 'Designation', 'Category', 'LinkedIn', 'Ticket', 'Room', 'Registration status', 'Payment status', 'Amount', 'Currency', 'Created'],
      rows: regs.map((r) => [r.registrationId, r.fullName, r.email, r.mobile, r.country, r.organization, r.designation, r.category, r.linkedin, r.ticketId?.name, r.roomId?.name, r.registrationStatus, r.paymentStatus, r.amount, r.currency, r.createdAt]),
    };
  }
  if (type === 'payments') {
    const payments = await Payment.find().sort({ createdAt: 1 }).populate<{ registrationId: any }>('registrationId', 'registrationId fullName email');
    return {
      columns: ['Booking ID', 'Name', 'Email', 'Provider', 'Order ID', 'Transaction ID', 'Amount', 'Refunded', 'Currency', 'Status', 'Signature verified', 'Created'],
      rows: payments.map((p) => [p.registrationId?.registrationId, p.registrationId?.fullName, p.registrationId?.email, p.provider, p.orderId, p.paymentId, p.amount, p.refundedAmount, p.currency, p.status, p.signatureVerified ? 'yes' : 'no', p.createdAt]),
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
