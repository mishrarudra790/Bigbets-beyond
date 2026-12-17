import type { Request } from 'express';
import { PassInvite, Registration, Ticket, getEvent } from '../models';
import { releaseSeat, takeSeat } from '../services/booking';
import { transaction, AppError, accessToken, clientUrls, handler, notFound, ok, randomToken, safeEqual } from '../utils';
import { notifyRegistration, queueMail } from '../services/email';
import { buildPayuRequest, money, payuConfigured, verifyPayuResponse } from '../services/payu';

async function assertInviteOpen(inviteId: unknown) {
  const invite = await PassInvite.findById(inviteId);
  if (!invite?.active || (invite.expiresAt && invite.expiresAt < new Date())) {
    throw new AppError(403, 'Your invitation is no longer active. Please contact the organisers.', 'INVALID_INVITE');
  }
}

/** Starts (or retries) a payment. Only the participant holding the private booking token may do this. */
export const startPayment = handler(async (req, res) => {
  const id = req.params.id;
  if (!safeEqual(req.get('x-access-token') ?? '', accessToken(id))) throw new AppError(401, 'This link is not valid. Please log in again.', 'UNAUTHENTICATED');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  if (reg.upgrade?.ticketId) {
    // Paying for a higher pass. The current one stays as it is until this succeeds.
    const [target, event] = await Promise.all([Ticket.findById(reg.upgrade.ticketId), getEvent()]);
    if (reg.registrationStatus !== 'approved' || !target?.price) throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');
    if (!payuConfigured() || !event.paidRegistrationEnabled) throw new AppError(503, 'Payments are not available right now.', 'PAYMENTS_UNAVAILABLE');
    if (reg.upgrade.inviteId) await assertInviteOpen(reg.upgrade.inviteId);
    const upgradeId = `${reg.registrationId}-${randomToken(5)}`;
    reg.set({ 'upgrade.transactionId': upgradeId });
    await reg.save();
    return ok(res, buildPayuRequest({ txnid: upgradeId, amount: target.price, productinfo: target.name, firstname: reg.fullName, email: reg.email, phone: reg.mobile, registrationId: reg.registrationId }));
  }
  if (reg.payment?.status === 'paid') throw new AppError(409, 'This booking is already paid.', 'ALREADY_PAID');
  if (reg.registrationStatus !== 'pending' || !reg.payment || reg.payment.status === 'not_required') throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');
  if (!payuConfigured() || !(await getEvent()).paidRegistrationEnabled) throw new AppError(503, 'Payments are not available right now.', 'PAYMENTS_UNAVAILABLE');
  if (reg.inviteId) await assertInviteOpen(reg.inviteId);
  const ticket = await Ticket.findById(reg.ticketId);
  const amount = ticket?.price ?? reg.payment.amount;
  if (!ticket || amount <= 0) throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');

  const txnid = `${reg.registrationId}-${randomToken(5)}`;
  reg.set({ 'payment.status': 'pending', 'payment.amount': amount, 'payment.transactionId': txnid });
  await reg.save();
  ok(res, buildPayuRequest({ txnid, amount, productinfo: ticket.name, firstname: reg.fullName, email: reg.email, phone: reg.mobile, registrationId: reg.registrationId }));
});

const back = (id: string, result: 'success' | 'failed') => `${clientUrls[0]}/booking/${encodeURIComponent(id)}?payment=${result}`;

/**
 * PayU sends the buyer here after paying (surl/furl) and may also call it server to server.
 * Nothing is trusted until the hash verifies, and the amount must equal the ticket price.
 */
export const payuReturn = handler(async (req: Request, res) => {
  const b = Object.fromEntries(Object.entries(req.body ?? {}).map(([k, v]) => [k, String(v)])) as Record<string, string>;
  if (!verifyPayuResponse(b)) throw new AppError(400, 'Payment response could not be verified', 'BAD_SIGNATURE');
  const id = b.udf1;
  if (!id || !b.txnid?.startsWith(`${id}-`)) throw new AppError(400, 'Unknown payment', 'BAD_PAYMENT');

  let paid = false;
  let confirmedNow = false;
  const reg = await transaction(async (session) => {
    const reg = await Registration.findOne({ registrationId: id }).session(session);
    if (!reg || !reg.payment) throw notFound('Registration');
    if (reg.upgrade?.ticketId && reg.upgrade.transactionId === b.txnid) {
      const target = await Ticket.findById(reg.upgrade.ticketId).session(session);
      if (b.status !== 'success' || !target || money(Number(b.amount)) !== money(target.price ?? 0)) return reg;
      paid = true;
      confirmedNow = true;
      // The money is taken, so the upgrade goes through even if the last seat has just gone.
      await releaseSeat(reg, session);
      reg.seatAllocated = Boolean(await takeSeat(target._id, session));
      reg.set({ ticketId: target._id, inviteId: reg.upgrade.inviteId, upgrade: undefined, 'payment.status': 'paid', 'payment.transactionId': b.txnid, 'payment.gatewayPaymentId': b.mihpayid ?? '', 'payment.method': b.mode ?? '', 'payment.amount': target.price, 'payment.paidAt': new Date() });
      await reg.save({ session });
      return reg;
    }
    if (reg.payment.status === 'paid') { paid = true; return reg; }
    const ticket = await Ticket.findById(reg.ticketId).session(session);
    const expected = ticket?.price ?? reg.payment.amount;
    if (b.status === 'success' && money(Number(b.amount)) === money(expected)) {
      paid = true;
      reg.set({ 'payment.status': 'paid', 'payment.transactionId': b.txnid, 'payment.gatewayPaymentId': b.mihpayid ?? '', 'payment.method': b.mode ?? '', 'payment.amount': expected, 'payment.paidAt': new Date() });
      // Only a still-pending booking is confirmed; one an admin rejected in the meantime stays as it is.
      if (reg.registrationStatus === 'pending' && reg.seatAllocated) { reg.registrationStatus = 'approved'; confirmedNow = true; }
    } else {
      reg.set({ 'payment.status': 'failed', 'payment.transactionId': b.txnid, 'payment.gatewayPaymentId': b.mihpayid ?? '' });
    }
    await reg.save({ session });
    return reg;
  });
  if (confirmedNow) queueMail(async () => { await notifyRegistration('booking_confirmation', reg); });
  res.redirect(303, back(id, paid ? 'success' : 'failed'));
});
