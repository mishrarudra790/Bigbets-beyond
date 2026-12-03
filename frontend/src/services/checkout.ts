import type { Booking, Order } from '../types';
import { post, tokenHeader } from './api';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void; on(event: string, cb: (r: any) => void): void };
  }
}

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error('Could not load the payment window. Check your connection or ad blocker.'));
    };
    document.body.appendChild(s);
  });
}

export const createOrder = (registrationId: string, provider: 'razorpay' | 'stripe', token: string) =>
  post<Order>('/payments/create-order', { registrationId, provider }, tokenHeader(token));

/** Resolves with the updated booking, or null if the window was closed. Verification happens on the server. */
export async function openRazorpay(order: Order, token: string): Promise<Booking | null> {
  await loadRazorpay();
  return new Promise((resolve, reject) => {
    let lastError = '';
    const rzp = new window.Razorpay!({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'Virtual AI Event Summit 2027',
      description: 'Summit registration',
      prefill: order.prefill,
      theme: { color: '#C18D2D' },
      handler: (response: unknown) => post<Booking>('/payments/verify', response, tokenHeader(token)).then(resolve, reject),
      modal: { ondismiss: () => (lastError ? reject(new Error(lastError)) : resolve(null)) },
    });
    rzp.on('payment.failed', (r) => (lastError = r?.error?.description ?? 'Payment failed'));
    rzp.open();
  });
}

export async function sandboxPay(order: Order, outcome: 'success' | 'failure', token: string): Promise<Booking | null> {
  const result = await post<Record<string, string>>('/payments/sandbox', { orderId: order.orderId, outcome }, tokenHeader(token));
  if (outcome === 'failure') throw new Error('Sandbox payment failed. Your seat is still held, so you can retry.');
  return post<Booking>('/payments/verify', result, tokenHeader(token));
}
