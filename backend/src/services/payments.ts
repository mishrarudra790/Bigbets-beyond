import { env } from '../config/env';
import { BookingHold, Payment, Registration, Room, Ticket } from '../models';
import { AppError, clientUrls, notFound, transaction } from '../utils';
import { expireHolds, isConfirmed, releaseSeat, takeSeat } from './booking';
import { notifyRegistration, queueMail } from './email';
import * as provider from './providers';

export async function createOrder(registrationId: string, name: 'razorpay' | 'stripe') {
  await expireHolds();
  const reg = await Registration.findOne({ registrationId });
  if (!reg) throw notFound('Registration');
  if (reg.registrationStatus !== 'pending_payment') {
    const expired = reg.registrationStatus === 'expired';
    throw new AppError(409, expired ? 'Your seat hold expired. Please register again.' : 'No payment is due for this registration', expired ? 'HOLD_EXPIRED' : 'NOT_PAYABLE');
  }
  const hold = await BookingHold.findOne({ registrationId: reg._id, status: 'active' });
  if (!hold) throw new AppError(409, 'Your seat hold expired. Please register again.', 'HOLD_EXPIRED');
  if (name === 'razorpay' && !provider.razorpayEnabled()) throw new AppError(400, 'Razorpay is not configured', 'PROVIDER_UNAVAILABLE');
  if (name === 'stripe') provider.stripe();

  const ticket = await Ticket.findById(reg.ticketId);
  // The amount always comes from the database, never from the client.
  const amountMinor = provider.toMinor(reg.amount);

  // A failed Razorpay order accepts further attempts, so it is reused rather than duplicated.
  const reusable = name === 'razorpay' ? ['created', 'failed'] : ['created'];
  let payment = await Payment.findOne({ registrationId: reg._id, provider: name, status: { $in: reusable } });
  if (!payment) {
    let orderId: string;
    let checkoutUrl: string | undefined;
    if (name === 'razorpay') {
      orderId = (await provider.razorpayCreateOrder(amountMinor, reg.currency, reg.registrationId)).id;
    } else {
      const session = await provider.stripe().checkout.sessions.create({
        mode: 'payment',
        customer_email: reg.email,
        client_reference_id: reg.registrationId,
        line_items: [{ quantity: 1, price_data: { currency: reg.currency.toLowerCase(), unit_amount: amountMinor, product_data: { name: `${ticket?.name ?? 'Summit pass'} – Virtual AI Event Summit 2027` } } }],
        // No access token here: the browser already holds it, and the provider does not need it.
        success_url: `${clientUrls[0]}/booking/${reg.registrationId}`,
        cancel_url: `${clientUrls[0]}/booking/${reg.registrationId}`,
      });
      orderId = session.id;
      checkoutUrl = session.url ?? undefined;
    }
    payment = await Payment.create({ registrationId: reg._id, provider: name, orderId, amount: reg.amount, currency: reg.currency, checkoutUrl, logs: [{ event: 'order_created' }] });
  }

  return {
    paymentRecordId: payment.id as string,
    provider: name,
    orderId: payment.orderId,
    amount: amountMinor,
    currency: payment.currency,
    keyId: name === 'razorpay' ? provider.razorpayKeyId() : undefined,
    checkoutUrl: payment.checkoutUrl,
    sandbox: name === 'razorpay' && provider.sandbox,
    holdExpiresAt: hold.expiresAt,
    prefill: { name: reg.fullName, email: reg.email, contact: reg.mobile },
  };
}

/**
 * The single place where money turns into a booking. Called by both the browser verification
 * and the webhook, in any order and any number of times.
 */
export async function settlePayment(orderId: string, paymentId: string, source: 'verify' | 'webhook') {
  const outcome = await transaction(async (session) => {
    const payment = await Payment.findOne({ orderId }).session(session);
    if (!payment) throw notFound('Payment order');
    const reg = await Registration.findById(payment.registrationId).session(session);
    if (!reg) throw notFound('Registration');

    // A failed order can still succeed on a later attempt, so only settled states short-circuit.
    if (!['created', 'failed'].includes(payment.status)) return { reg, payment, first: false };

    payment.paymentId = paymentId;
    payment.signatureVerified = true;
    payment.logs.push({ event: 'captured', detail: source });

    const alreadyPaid = ['paid', 'refund_due', 'partially_refunded', 'refunded'].includes(reg.paymentStatus);
    let bookable = !alreadyPaid && ['pending_payment', 'expired'].includes(reg.registrationStatus);

    if (bookable && !reg.seatAllocated) {
      // Paid after the hold expired: only honour it if a seat and the email slot are still free.
      const other = await Registration.exists({ email: reg.email, active: true, _id: { $ne: reg._id } }).session(session);
      bookable = !other && Boolean(await takeSeat(reg.ticketId, session));
      if (bookable) reg.seatAllocated = true;
    }

    if (bookable) {
      payment.status = 'successful';
      reg.paymentStatus = 'paid';
      reg.registrationStatus = reg.requiresApproval ? 'pending' : 'approved';
      reg.active = true;
      await BookingHold.updateOne({ registrationId: reg._id }, { status: 'converted' }, { session });
    } else {
      payment.status = 'refund_due';
      payment.logs.push({ event: 'refund_due', detail: alreadyPaid ? 'duplicate payment' : 'seat no longer available' });
      if (!alreadyPaid) {
        reg.paymentStatus = 'refund_due';
        reg.registrationStatus = 'cancelled';
        reg.active = false;
      }
    }
    await payment.save({ session });
    await reg.save({ session });
    return { reg, payment, first: true };
  });

  const { reg, payment, first } = outcome;
  if (first && payment.status === 'successful') {
    queueMail(async () => {
      await notifyRegistration('payment_success', reg, [['Transaction ID', paymentId]]);
      if (isConfirmed(reg)) await notifyRegistration('booking_confirmation', reg);
    });
  } else if (first) {
    queueMail(() => notifyRegistration('payment_refund_due', reg, [['Transaction ID', paymentId]]));
  }
  return outcome;
}

/** A failed attempt keeps the hold so the participant can retry. */
export async function markFailed(orderId: string, reason: string) {
  const payment = await Payment.findOneAndUpdate(
    { orderId, status: 'created' },
    { status: 'failed', $push: { logs: { event: 'failed', detail: reason.slice(0, 300) } } },
    { new: true },
  );
  if (!payment) return;
  const reg = await Registration.findOneAndUpdate(
    { _id: payment.registrationId, registrationStatus: 'pending_payment' },
    { paymentStatus: 'failed' },
    { new: true },
  );
  if (reg) queueMail(() => notifyRegistration('payment_failed', reg));
}

/** Applies a refunded total reported by us or by the provider. Idempotent because it takes totals. */
export async function applyRefundTotal(paymentDbId: string, total: number, detail: string) {
  await transaction(async (session) => {
    const payment = await Payment.findById(paymentDbId).session(session);
    if (!payment || total <= payment.refundedAmount + 1e-9) return;
    // A duplicate charge is refunded without touching the booking backed by another payment.
    const duplicate = await Payment.exists({ registrationId: payment.registrationId, status: 'successful', _id: { $ne: payment._id } }).session(session);
    payment.refundedAmount = Math.min(total, payment.amount);
    const full = payment.refundedAmount >= payment.amount - 1e-9;
    payment.status = full ? 'refunded' : 'partially_refunded';
    payment.logs.push({ event: 'refunded', detail });
    await payment.save({ session });

    if (duplicate) return;
    const reg = await Registration.findById(payment.registrationId).session(session);
    if (!reg) return;
    reg.paymentStatus = full ? 'refunded' : 'partially_refunded';
    if (full) {
      await releaseSeat(reg, session);
      await Room.updateMany({ assignedParticipants: reg._id }, { $pull: { assignedParticipants: reg._id } }, { session });
      reg.roomId = null;
      if (reg.registrationStatus !== 'rejected') reg.registrationStatus = 'cancelled';
      reg.active = false;
    }
    await reg.save({ session });
  });
}

export async function refundPayment(id: string, amount?: number) {
  if (!(await Payment.exists({ _id: id }))) throw notFound('Payment');
  // Lock the record so two admins cannot issue the same refund at once.
  const payment = await Payment.findOneAndUpdate(
    { _id: id, refundPending: false, status: { $in: ['successful', 'refund_due', 'partially_refunded'] } },
    { refundPending: true },
    { new: true },
  );
  if (!payment) throw new AppError(409, 'This payment cannot be refunded right now', 'NOT_REFUNDABLE');
  try {
    const remaining = payment.amount - payment.refundedAmount;
    const value = amount ?? remaining;
    if (!payment.paymentId || value <= 0 || value > remaining + 1e-9) throw new AppError(400, `Refund must be more than 0 and at most ${remaining}`, 'INVALID_AMOUNT');
    if (payment.provider === 'razorpay') {
      await provider.razorpayRefund(payment.paymentId, provider.toMinor(value));
    } else {
      await provider.stripe().refunds.create({ payment_intent: payment.paymentId, amount: provider.toMinor(value) });
    }
    await applyRefundTotal(id, payment.refundedAmount + value, `admin refund ${value}`);
  } finally {
    await Payment.updateOne({ _id: id }, { refundPending: false });
  }
  return Payment.findById(id);
}

export const providersInfo = () => ({
  razorpay: provider.razorpayEnabled(),
  stripe: provider.stripeEnabled(),
  sandbox: provider.sandbox,
  holdMinutes: env.HOLD_MINUTES,
});
