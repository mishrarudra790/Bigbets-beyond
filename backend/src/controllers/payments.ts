import type { Request } from 'express';
import { PassInvite, Registration, Ticket, getEvent } from '../models';
import { releaseSeat, takeSeat } from '../services/booking';
import { assertPrice, assertStatus, blockedStatus, priceNow, rank, saleStatus } from '../services/passes';
import { transaction, AppError, clientUrls, handler, notFound, ok, randomToken } from '../utils';
import { logSecurity, verifyParticipant } from '../services/security';
import { notifyRegistration, queueMail } from '../services/email';
import { buildPayuRequest, money, payuConfigured, verifyPayuResponse } from '../services/payu';

async function assertInviteOpen(inviteId: unknown) {
  const invite = await PassInvite.findById(inviteId);
  if (!invite?.active || (invite.expiresAt && invite.expiresAt < new Date())) {
    throw new AppError(403, 'Your invitation is no longer active. Please contact the organisers.', 'INVALID_INVITE');
  }
  return invite;
}

/** Starts (or retries) a payment. Only the participant holding the private booking token may do this. */
export const startPayment = handler(async (req, res) => {
  const id = req.params.id;
  if (!(await verifyParticipant(id, req.get('x-access-token') ?? ''))) throw new AppError(401, 'This link is not valid. Please log in again.', 'UNAUTHENTICATED');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  // The amount the buyer was shown, when the page sends it.
  const expected = typeof req.body?.expectedPrice === 'number' ? (req.body.expectedPrice as number) : undefined;
  if (reg.upgrade?.ticketId) {
    // Paying for a higher pass. The current one stays as it is until this succeeds.
    const [target, event] = await Promise.all([Ticket.findById(reg.upgrade.ticketId), getEvent()]);
    if (reg.registrationStatus !== 'approved' || !target) throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');
    if (!payuConfigured() || !event.paidRegistrationEnabled) throw new AppError(503, 'Payments are not available right now.', 'PAYMENTS_UNAVAILABLE');
    const invite = reg.upgrade.inviteId ? await assertInviteOpen(reg.upgrade.inviteId) : null;
    assertStatus(saleStatus(target));
    const amount = priceNow(target, invite);
    if (amount <= 0) throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');
    assertPrice(expected, amount);
    const upgradeId = `${reg.registrationId}-${randomToken(5)}`;
    reg.set({ 'upgrade.transactionId': upgradeId });
    reg.quotes.push({ txnid: upgradeId, amount, ticketId: target._id, inviteId: reg.upgrade.inviteId });
    await reg.save();
    return ok(res, buildPayuRequest({ txnid: upgradeId, amount, productinfo: target.name, firstname: reg.fullName, email: reg.email, phone: reg.mobile, registrationId: reg.registrationId }));
  }
  if (reg.payment?.status === 'paid') throw new AppError(409, 'This booking is already paid.', 'ALREADY_PAID');
  if (reg.registrationStatus !== 'pending' || !reg.payment || reg.payment.status === 'not_required') throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');
  if (!payuConfigured() || !(await getEvent()).paidRegistrationEnabled) throw new AppError(503, 'Payments are not available right now.', 'PAYMENTS_UNAVAILABLE');
  const invite = reg.inviteId ? await assertInviteOpen(reg.inviteId) : null;
  const ticket = await Ticket.findById(reg.ticketId);
  if (ticket?.tier) assertStatus(blockedStatus(ticket));
  const amount = !ticket ? 0 : ticket.tier ? priceNow(ticket, invite) : ticket.price ?? reg.payment.amount;
  if (!ticket || amount <= 0) throw new AppError(409, 'No payment is due for this booking.', 'NO_PAYMENT_DUE');
  assertPrice(expected ?? reg.payment.amount, amount);

  const txnid = `${reg.registrationId}-${randomToken(5)}`;
  reg.set({ 'payment.status': 'pending', 'payment.amount': amount, 'payment.transactionId': txnid });
  reg.quotes.push({ txnid, amount, ticketId: ticket._id });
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
  if (!verifyPayuResponse(b)) {
    // A forged or altered payment confirmation: nothing is marked paid, and the organisers can see it was tried.
    await logSecurity('payment_invalid', { req, detail: { txnid: String(b.txnid ?? '').slice(0, 60), status: b.status } });
    throw new AppError(400, 'Payment response could not be verified', 'BAD_SIGNATURE');
  }
  const id = b.udf1;
  if (!id || !b.txnid?.startsWith(`${id}-`)) throw new AppError(400, 'Unknown payment', 'BAD_PAYMENT');

  let paid = false;
  let confirmedNow = false;
  const reg = await transaction(async (session) => {
    const reg = await Registration.findOne({ registrationId: id }).session(session);
    if (!reg || !reg.payment) throw notFound('Registration');
    // What we quoted for this very transaction. A later price change does not affect it.
    const quote = reg.quotes.find((q) => q.txnid === b.txnid);
    const gateway = b.mihpayid ?? '';
    if (quote?.paidAt) { paid = true; return reg; }

    if (quote?.ticketId && String(quote.ticketId) !== String(reg.ticketId)) {
      // A move to a higher pass. A failed attempt leaves the current pass as it is.
      const [target, current] = await Promise.all([Ticket.findById(quote.ticketId).session(session), Ticket.findById(reg.ticketId).session(session)]);
      if (b.status !== 'success' || !target || money(Number(b.amount)) !== money(quote.amount!)) return reg;
      paid = true;
      quote.paidAt = new Date();
      quote.gatewayPaymentId = gateway;
      // Never move down, and never revive a rejected booking: the payment is only recorded for the organisers.
      if (reg.registrationStatus === 'approved' && rank(target.tier!) > rank(current?.tier ?? '')) {
        confirmedNow = true;
        // The money is taken, so the upgrade goes through even if the last seat has just gone.
        await releaseSeat(reg, session);
        reg.seatAllocated = Boolean(await takeSeat(target._id, session));
        reg.set({ ticketId: target._id, inviteId: quote.inviteId, upgrade: undefined, 'payment.status': 'paid', 'payment.transactionId': b.txnid, 'payment.gatewayPaymentId': gateway, 'payment.method': b.mode ?? '', 'payment.amount': quote.amount, 'payment.paidAt': new Date() });
      }
      await reg.save({ session });
      return reg;
    }

    if (reg.payment.status === 'paid') { paid = true; return reg; }
    const ticket = await Ticket.findById(reg.ticketId).session(session);
    const expected = quote?.amount ?? ticket?.price ?? reg.payment.amount;
    if (b.status === 'success' && money(Number(b.amount)) === money(expected)) {
      paid = true;
      if (quote) { quote.paidAt = new Date(); quote.gatewayPaymentId = gateway; }
      reg.set({ 'payment.status': 'paid', 'payment.transactionId': b.txnid, 'payment.gatewayPaymentId': gateway, 'payment.method': b.mode ?? '', 'payment.amount': expected, 'payment.paidAt': new Date() });
      // Only a still-pending booking is confirmed; one an admin rejected in the meantime stays as it is.
      if (reg.registrationStatus === 'pending' && reg.seatAllocated) { reg.registrationStatus = 'approved'; confirmedNow = true; }
    } else {
      reg.set({ 'payment.status': 'failed', 'payment.transactionId': b.txnid, 'payment.gatewayPaymentId': gateway });
    }
    await reg.save({ session });
    return reg;
  });
  if (confirmedNow) queueMail(async () => { await notifyRegistration('booking_confirmation', reg); });
  res.redirect(303, back(id, paid ? 'success' : 'failed'));
});
