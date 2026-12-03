import Stripe from 'stripe';
import { env, isProd } from '../config/env';
import { AppError, hmac, randomToken, safeEqual } from '../utils';

// Sandbox mode imitates Razorpay for local development and tests. It is refused in production.
export const sandbox = !isProd && env.PAYMENT_SANDBOX;
export const SANDBOX_SECRET = 'sandbox-key-secret';
export const SANDBOX_WEBHOOK_SECRET = 'sandbox-webhook-secret';

export const razorpayEnabled = () => sandbox || Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
export const stripeEnabled = () => Boolean(env.STRIPE_SECRET_KEY);
export const razorpayKeyId = () => (sandbox ? 'rzp_sandbox' : env.RAZORPAY_KEY_ID);
const keySecret = () => (sandbox ? SANDBOX_SECRET : env.RAZORPAY_KEY_SECRET);
const webhookSecret = () => (sandbox ? SANDBOX_WEBHOOK_SECRET : env.RAZORPAY_WEBHOOK_SECRET);

let stripeClient: Stripe | null = null;
export function stripe() {
  if (!stripeEnabled()) throw new AppError(400, 'Stripe is not configured', 'PROVIDER_UNAVAILABLE');
  return (stripeClient ??= new Stripe(env.STRIPE_SECRET_KEY));
}

async function razorpayRequest<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(502, json?.error?.description ?? 'Payment provider error', 'PROVIDER_ERROR');
  return json as T;
}

export async function razorpayCreateOrder(amountMinor: number, currency: string, receipt: string): Promise<{ id: string }> {
  if (sandbox) return { id: `order_sbx_${randomToken(8)}` };
  return razorpayRequest('/orders', { amount: amountMinor, currency, receipt, payment_capture: 1 });
}

export async function razorpayFetchPayment(paymentId: string) {
  if (sandbox) return null;
  return razorpayRequest<{ status: string; order_id: string; amount: number; currency: string }>(`/payments/${encodeURIComponent(paymentId)}`);
}

export async function razorpayRefund(paymentId: string, amountMinor: number) {
  if (sandbox) return { id: `rfnd_sbx_${randomToken(8)}` };
  return razorpayRequest<{ id: string }>(`/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountMinor });
}

export const razorpaySignature = (orderId: string, paymentId: string) => hmac(keySecret(), `${orderId}|${paymentId}`);
export const verifyRazorpaySignature = (orderId: string, paymentId: string, signature: string) =>
  safeEqual(razorpaySignature(orderId, paymentId), signature);
export const verifyRazorpayWebhook = (raw: Buffer, signature: string) =>
  Boolean(webhookSecret()) && safeEqual(hmac(webhookSecret(), raw), signature);

// All supported currencies (INR, USD, EUR, GBP) have two decimal places.
export const toMinor = (amount: number) => Math.round(amount * 100);
