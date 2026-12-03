import type { Request } from 'express';
import { BookingHold, Payment, Registration, Room, Session, getEvent } from '../models';
import { audit, readAdmin } from '../middleware';
import { createRegistration, expireHolds, isConfirmed, setRegistrationStatus } from '../services/booking';
import { sendMail } from '../services/email';
import { createOrder, markFailed, providersInfo, refundPayment, settlePayment } from '../services/payments';
import * as provider from '../services/providers';
import { AppError, accessToken, bookingUrl, escapeRegex, handler, notFound, ok, safeEqual } from '../utils';

/** Participants prove ownership with the private token from their link; admins use their session. */
async function authorise(req: Request, registrationId: string) {
  const token = req.get('x-access-token') ?? '';
  if (token && safeEqual(token, accessToken(registrationId))) return 'participant';
  if (await readAdmin(req)) return 'admin';
  throw new AppError(401, 'This link is not valid. Request a new booking link by email.', 'UNAUTHENTICATED');
}

async function publicView(registrationId: string) {
  const reg = await Registration.findOne({ registrationId }).populate<{ ticketId: any }>('ticketId', 'name').populate<{ roomId: any }>('roomId', 'name');
  if (!reg) throw notFound('Registration');
  const [event, hold] = await Promise.all([getEvent(), BookingHold.findOne({ registrationId: reg._id, status: 'active' })]);
  return {
    registrationId: reg.registrationId,
    fullName: reg.fullName,
    email: reg.email,
    ticket: reg.ticketId?.name ?? '',
    amount: reg.amount,
    currency: reg.currency,
    registrationStatus: reg.registrationStatus,
    paymentStatus: reg.paymentStatus,
    confirmed: isConfirmed(reg),
    room: reg.roomId ? { id: reg.roomId._id, name: reg.roomId.name } : null,
    holdExpiresAt: hold?.expiresAt ?? null,
    eventName: event.name,
    eventDate: event.startTime,
  };
}

export const register = handler(async (req, res) => {
  const { reg, holdExpiresAt } = await createRegistration(req.body);
  ok(
    res,
    { ...(await publicView(reg.registrationId)), accessToken: accessToken(reg.registrationId), paymentRequired: reg.amount > 0, holdExpiresAt },
    201,
  );
});

export const getRegistration = handler(async (req, res) => {
  const id = req.params.id;
  // Admins may use either the database id or the public registration id.
  if (/^[a-f0-9]{24}$/i.test(id)) {
    if (!(await readAdmin(req))) throw new AppError(401, 'Please sign in', 'UNAUTHENTICATED');
    const reg = await Registration.findById(id).populate('ticketId', 'name price currency').populate('roomId', 'name');
    if (!reg) throw notFound('Registration');
    return ok(res, { ...reg.toObject(), payments: await Payment.find({ registrationId: reg._id }).sort({ createdAt: -1 }) });
  }
  await authorise(req, id);
  await expireHolds();
  ok(res, await publicView(id));
});

export function registrationFilter(q: { search?: string; country?: string; ticketId?: string; status?: string; unassigned?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }, { registrationId: rx }];
  }
  if (q.country) filter.country = q.country;
  if (q.ticketId) filter.ticketId = q.ticketId;
  if (q.status) filter.registrationStatus = q.status;
  if (q.unassigned) filter.roomId = null;
  return filter;
}

export const listRegistrations = handler(async (req, res) => {
  await expireHolds();
  const q = req.query as any;
  const filter = registrationFilter(q);
  const [items, total, countries] = await Promise.all([
    Registration.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).populate('ticketId', 'name').populate('roomId', 'name'),
    Registration.countDocuments(filter),
    Registration.distinct('country'),
  ]);
  ok(res, items, 200, { total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), countries: countries.sort() });
});

export const updateStatus = handler(async (req, res) => {
  const reg = await setRegistrationStatus(req.params.id, req.body.status);
  await audit(req, `registration.${req.body.status}`, reg.registrationId);
  ok(res, reg);
});

export const accessLink = handler(async (req, res) => {
  const reg = await Registration.findOne({ email: req.body.email }).sort({ active: -1, createdAt: -1 });
  if (reg) {
    await sendMail(reg.email, 'access_link', 'Your private booking link', {
      title: 'Your booking link',
      paragraphs: [`Hello ${reg.fullName},`, 'Open your booking with the button below. Do not share this link.'],
      rows: [['Registration ID', reg.registrationId]],
      button: { label: 'Open my booking', url: bookingUrl(reg.registrationId) },
    });
  }
  ok(res, { message: 'If a registration exists for that email, we have sent the link.' });
});

export const joinRoom = handler(async (req, res) => {
  const id = req.params.id;
  if ((await authorise(req, id)) !== 'participant') throw new AppError(403, 'Only the participant can join', 'FORBIDDEN');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  if (!isConfirmed(reg)) throw new AppError(403, 'Your booking is not confirmed yet', 'NOT_ELIGIBLE');
  const room = await Room.findOne({ _id: reg.roomId, assignedParticipants: reg._id }).populate('leaderId', 'name');
  if (!room) throw new AppError(403, 'You have not been assigned to a room yet', 'NO_ROOM');
  if (!room.meetingUrl) throw new AppError(409, 'The joining link has not been published yet. Please check back closer to the event.', 'NO_LINK');
  const schedule = await Session.find({ roomId: room._id }).sort({ startTime: 1 }).select('title startTime endTime');
  ok(res, { room: room.name, meetingUrl: room.meetingUrl, qaInfo: room.qaInfo, schedule });
});

// ---------- Payments ----------
export const createPaymentOrder = handler(async (req, res) => {
  await authorise(req, req.body.registrationId);
  ok(res, await createOrder(req.body.registrationId, req.body.provider), 201);
});

export const verifyPayment = handler(async (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
  const record = await Payment.findOne({ orderId, provider: 'razorpay' });
  if (!record) throw notFound('Payment order');
  const reg = await Registration.findById(record.registrationId);
  if (!reg) throw notFound('Registration');
  await authorise(req, reg.registrationId);

  if (!provider.verifyRazorpaySignature(orderId, paymentId, signature)) {
    await Payment.updateOne({ _id: record._id }, { $push: { logs: { event: 'bad_signature' } } });
    throw new AppError(400, 'Payment verification failed', 'BAD_SIGNATURE');
  }
  const remote = await provider.razorpayFetchPayment(paymentId);
  if (remote) {
    if (remote.order_id !== orderId || remote.amount !== provider.toMinor(record.amount) || remote.currency !== record.currency) {
      throw new AppError(400, 'Payment details do not match the order', 'MISMATCH');
    }
    // Not captured yet: the webhook will finish the booking.
    if (remote.status !== 'captured') return ok(res, { ...(await publicView(reg.registrationId)), processing: true });
  }
  await settlePayment(orderId, paymentId, 'verify');
  ok(res, await publicView(reg.registrationId));
});

/** Development only: stands in for Razorpay Checkout. */
export const sandboxCheckout = handler(async (req, res) => {
  if (!provider.sandbox) throw notFound('Route');
  const record = await Payment.findOne({ orderId: req.body.orderId });
  if (!record) throw notFound('Payment order');
  const reg = await Registration.findById(record.registrationId);
  if (!reg) throw notFound('Registration');
  await authorise(req, reg.registrationId);
  if (req.body.outcome === 'failure') {
    await markFailed(record.orderId, 'Sandbox: simulated failure');
    return ok(res, { failed: true });
  }
  const paymentId = `pay_sbx_${record.id}`;
  ok(res, { razorpay_order_id: record.orderId, razorpay_payment_id: paymentId, razorpay_signature: provider.razorpaySignature(record.orderId, paymentId) });
});

export const paymentProviders = handler(async (_req, res) => ok(res, providersInfo()));

export const getPayment = handler(async (req, res) => {
  const { paymentId } = req.params;
  const or: object[] = [{ paymentId }, { orderId: paymentId }];
  if (/^[a-f0-9]{24}$/i.test(paymentId)) or.push({ _id: paymentId });
  const payment = await Payment.findOne({ $or: or });
  const reg = payment && (await Registration.findById(payment.registrationId));
  const admin = await readAdmin(req);
  const owns = reg && safeEqual(req.get('x-access-token') ?? '', accessToken(reg.registrationId));
  // The same answer for "missing" and "not yours" so ids cannot be probed.
  if (!payment || !reg || (!owns && !admin)) throw notFound('Payment');
  ok(res, {
    id: payment.id, provider: payment.provider, orderId: payment.orderId, paymentId: payment.paymentId, amount: payment.amount,
    currency: payment.currency, status: payment.status, createdAt: payment.createdAt, registrationId: reg.registrationId,
    ...(admin ? { signatureVerified: payment.signatureVerified, refundedAmount: payment.refundedAmount, logs: payment.logs } : {}),
  });
});

export const listPayments = handler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const status = typeof req.query.status === 'string' && req.query.status ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([
    Payment.find(status).sort({ createdAt: -1 }).skip((page - 1) * 20).limit(20).populate('registrationId', 'registrationId fullName email paymentStatus registrationStatus'),
    Payment.countDocuments(status),
  ]);
  ok(res, items, 200, { total, page, pages: Math.max(1, Math.ceil(total / 20)) });
});

export const refund = handler(async (req, res) => {
  const payment = await refundPayment(req.params.id, req.body.amount);
  await audit(req, 'payment.refund', req.params.id, { amount: req.body.amount ?? 'full' });
  ok(res, payment);
});
