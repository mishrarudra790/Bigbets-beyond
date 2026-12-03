import { env } from '../config/env';
import { Payment, WebhookEvent } from '../models';
import { applyRefundTotal, markFailed, settlePayment } from '../services/payments';
import { stripe, toMinor, verifyRazorpayWebhook } from '../services/providers';
import { AppError, handler, ok, sha256 } from '../utils';

/** Records the event only after processing succeeds, so provider retries recover from crashes. */
async function once(eventId: string, providerName: string, type: string, work: () => Promise<void>) {
  if (await WebhookEvent.exists({ eventId })) return false;
  await work(); // every state change is itself idempotent, which covers concurrent deliveries
  await WebhookEvent.create({ eventId, provider: providerName, type }).catch((e) => {
    if (e?.code !== 11000) throw e;
  });
  return true;
}

async function settleChecked(orderId: string, paymentId: string, amountMinor: number, currency: string) {
  const record = await Payment.findOne({ orderId });
  if (!record) return; // not one of ours
  if (toMinor(record.amount) !== amountMinor || record.currency.toUpperCase() !== currency.toUpperCase()) {
    await Payment.updateOne({ _id: record._id }, { $push: { logs: { event: 'amount_mismatch', detail: `${currency} ${amountMinor}` } } });
    return;
  }
  await settlePayment(orderId, paymentId, 'webhook');
}

async function razorpay(raw: Buffer, signature: string, headerId?: string) {
  if (!verifyRazorpayWebhook(raw, signature)) throw new AppError(400, 'Invalid webhook signature', 'BAD_SIGNATURE');
  const event = JSON.parse(raw.toString('utf8'));
  return once(headerId || sha256(raw.toString('utf8')), 'razorpay', event.event, async () => {
    const p = event.payload?.payment?.entity;
    if (!p) return;
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      await settleChecked(p.order_id, p.id, p.amount, p.currency);
    } else if (event.event === 'payment.failed') {
      await markFailed(p.order_id, p.error_description ?? 'Payment failed');
    } else if (event.event === 'refund.processed') {
      const record = await Payment.findOne({ paymentId: p.id });
      if (record) await applyRefundTotal(record.id, (p.amount_refunded ?? 0) / 100, 'razorpay webhook');
    }
  });
}

async function stripeHook(raw: Buffer, signature: string) {
  let event;
  try {
    event = stripe().webhooks.constructEvent(raw, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    throw new AppError(400, 'Invalid webhook signature', 'BAD_SIGNATURE');
  }
  return once(event.id, 'stripe', event.type, async () => {
    const o: any = event.data.object;
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) && o.payment_status === 'paid') {
      await settleChecked(o.id, String(o.payment_intent), o.amount_total, o.currency);
    } else if (['checkout.session.expired', 'checkout.session.async_payment_failed'].includes(event.type)) {
      await markFailed(o.id, event.type);
    } else if (event.type === 'charge.refunded') {
      const record = await Payment.findOne({ paymentId: String(o.payment_intent) });
      if (record) await applyRefundTotal(record.id, o.amount_refunded / 100, 'stripe webhook');
    }
  });
}

export const paymentWebhook = handler(async (req, res) => {
  const raw = req.body as Buffer;
  if (!Buffer.isBuffer(raw)) throw new AppError(400, 'Expected a raw JSON body', 'BAD_REQUEST');
  const rzp = req.get('x-razorpay-signature');
  const str = req.get('stripe-signature');
  if (!rzp && !str) throw new AppError(400, 'Missing webhook signature', 'BAD_SIGNATURE');
  const processed = rzp ? await razorpay(raw, rzp, req.get('x-razorpay-event-id')) : await stripeHook(raw, str!);
  ok(res, { processed });
});
