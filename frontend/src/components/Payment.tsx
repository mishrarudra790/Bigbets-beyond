import { useEffect, useState } from 'react';
import { useEvent } from '../context/EventContext';
import { errorMessage } from '../services/api';
import { createOrder, openRazorpay, sandboxPay } from '../services/checkout';
import type { Booking, Order } from '../types';
import { money } from '../utils/format';
import { Alert } from './ui';

function HoldTimer({ until }: { until: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return left ? (
    <Alert tone="info">Your seat is held for <strong className="tabular-nums">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</strong></Alert>
  ) : (
    <Alert>Your seat hold has expired. Please register again.</Alert>
  );
}

export default function Payment({ booking, token, onDone }: { booking: Booking; token: string; onDone: (b: Booking) => void }) {
  const { event } = useEvent();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sandboxOrder, setSandboxOrder] = useState<Order | null>(null);
  const providers = event?.payments;

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const pay = (provider: 'razorpay' | 'stripe') =>
    run(async () => {
      const order = await createOrder(booking.registrationId, provider, token);
      if (provider === 'stripe') {
        window.location.assign(order.checkoutUrl!);
        return;
      }
      if (order.sandbox) return setSandboxOrder(order);
      const result = await openRazorpay(order, token);
      if (result) onDone(result);
    });

  const simulate = (outcome: 'success' | 'failure') =>
    run(async () => {
      const result = await sandboxPay(sandboxOrder!, outcome, token);
      if (result) onDone(result);
    });

  return (
    <div className="space-y-4">
      {booking.holdExpiresAt && <HoldTimer until={booking.holdExpiresAt} />}
      <div className="flex items-baseline justify-between border-b border-white/10 pb-3">
        <span className="text-soft">{booking.ticket}</span>
        <span className="font-display text-2xl font-semibold">{money(booking.amount, booking.currency)}</span>
      </div>
      <ul className="grid grid-cols-2 gap-2 text-sm text-soft sm:grid-cols-5">
        {['UPI', 'Debit Card', 'Credit Card', 'Net Banking', 'International Cards*'].map((m) => (
          <li key={m} className="rounded-lg border border-white/10 px-2 py-2 text-center">{m}</li>
        ))}
      </ul>
      <p className="text-xs text-white/45">Choose your method in the secure payment window. *Where supported. We never see or store card details.</p>

      {error && <Alert>{error}</Alert>}

      {sandboxOrder ? (
        <div className="rounded-xl border border-dashed border-gold p-4">
          <p className="mb-3 text-sm text-gold">Sandbox checkout (development only). No money moves.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="btn-gold" disabled={busy} onClick={() => simulate('success')}>Simulate successful payment</button>
            <button className="btn-ghost" disabled={busy} onClick={() => simulate('failure')}>Simulate failure</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row">
          {providers?.razorpay && (
            <button className="btn-gold flex-1" disabled={busy} onClick={() => pay('razorpay')}>{busy ? 'Please wait…' : `Pay ${money(booking.amount, booking.currency)}`}</button>
          )}
          {providers?.stripe && <button className="btn-ghost flex-1" disabled={busy} onClick={() => pay('stripe')}>International card (Stripe)</button>}
          {providers && !providers.razorpay && !providers.stripe && <Alert>Online payment is not available right now. Please contact the organizers.</Alert>}
        </div>
      )}
    </div>
  );
}
