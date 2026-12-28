import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Confirmation from '../components/Confirmation';
import { consentPayload } from '../components/Legal';
import RegistrationCard, { SubmitPayload } from '../components/registration/RegistrationCard';
import type { RegistrationFormConfig } from '../components/registration/types';
import PassBadge from '../components/PassBadge';
import { Alert, Async, Fancy } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useFetch } from '../hooks/useFetch';
import { errorMessage, post, saveBooking } from '../services/api';
import { Pass, PassCard, RANK, STATUS_TEXT, useAutoRefresh, useMyBooking } from '../components/passes';
import type { Booking, Legal } from '../types';
import { payNow, rupees, withPrice } from '../services/payments';

export const CATEGORIES = ['Senior Professional', 'Founder / Entrepreneur', 'AI Expert / Researcher', 'Student', 'Other'] as const;

/** Public sign-up: one compact card. The extra details are optional and move to "Complete your profile" in the dashboard. */
export default function Register() {
  const { event } = useEvent();
  const tickets = useFetch<{ paymentsOpen: boolean; passes: Pass[] }>('/passes');
  const form = useFetch<RegistrationFormConfig>('/registration-form');
  const mine = useMyBooking();
  useAutoRefresh(tickets.refresh);
  const legal = useFetch<Legal>('/legal');
  const navigate = useNavigate();
  const [ticketId, setTicketId] = useState('');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);

  const onSale = tickets.data?.passes ?? [];
  const paymentsOpen = Boolean(tickets.data?.paymentsOpen);
  const ticket = onSale.find((t) => t._id === ticketId) ?? onSale[0];

  async function submit({ values, communication }: SubmitPayload) {
    if (!ticket || !legal.data) return;
    setBusy(true);
    setError('');
    setDuplicate(false);
    try {
      const body = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && String(v).trim() !== ''));
      const result = await withPrice(ticket.price, (expectedPrice) => post<Booking & { accessToken: string }>('/registrations', {
        ...body, ticketId: ticket._id, expectedPrice,
        ...consentPayload({ acceptTerms: true, acceptPrivacy: true, communicationConsent: communication, recordingConsent: false }, legal.data!),
      }));
      saveBooking(result.registrationId, result.accessToken);
      // A paid pass goes to PayU's secure page; the booking is confirmed once PayU reports success.
      if (result.payment?.status === 'pending') {
        await payNow(result.registrationId, result.accessToken, result.payment.amount);
        return;
      }
      // A confirmed booking goes straight to the digital ticket on the booking page.
      if (result.confirmed && result.registrationStatus === 'approved') {
        navigate(`/booking/${result.registrationId}`);
        return;
      }
      setBooking(result);
      window.scrollTo(0, 0);
    } catch (e: any) {
      // New policy text has to be read and accepted again.
      if (e?.response?.data?.error?.code === 'POLICY_UPDATED') legal.reload();
      const already = ['ALREADY_REGISTERED', 'DUPLICATE_REGISTRATION'].includes(e?.response?.data?.error?.code);
      setDuplicate(already);
      setError(errorMessage(e));
      // Someone who already has a ticket is taken to the login page, where their ticket is waiting.
      if (already) window.setTimeout(() => navigate('/login'), 5000);
      tickets.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (event && !event.published) {
    return (
      <div className="container-x max-w-2xl py-20 text-center">
        <h1 className="h-section"><Fancy text="Registration opens soon" /></h1>
        <p className="mt-4 text-soft">Please check back shortly.</p>
        <Link to="/" className="btn-ghost mt-6">Back to home</Link>
      </div>
    );
  }

  // A signed-in participant never registers twice: a higher pass is an upgrade.
  async function upgrade(t: Pass) {
    setBusy(true);
    setError('');
    try {
      const { amount } = await withPrice(t.price, (expectedPrice) => post<{ amount: number }>('/passes/upgrade', { tier: t.tier, expectedPrice }, { headers: { 'X-Registration-Id': mine!.registrationId, 'X-Access-Token': mine!.token } }));
      await payNow(mine!.registrationId, mine!.token, amount);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      tickets.refresh();
    }
  }
  const buyable = (t: Pass) => t.open && (!t.price || paymentsOpen);
  const upgradable = (t: Pass) => Boolean(mine?.passTier) && RANK.indexOf(t.tier) > RANK.indexOf(mine!.passTier as Pass['tier']);
  const cardAction = (t: Pass) => {
    if (upgradable(t)) return buyable(t) ? `Upgrade for ${rupees(t.price)}` : 'Upgrades open soon';
    if (!t.open) return STATUS_TEXT[t.status];
    return 'Included in your booking';
  };

  if (booking) {
    return (
      <div className="container-x max-w-md py-10 sm:py-14">
        <div className="glass p-5 sm:p-8">
          <Confirmation booking={booking} />
          <div className="mt-6 flex flex-col gap-3">
            <Link className="btn-primary" to={`/booking/${booking.registrationId}`}>View my booking</Link>
            <Link className="btn-ghost" to="/">Back to home</Link>
          </div>
        </div>
      </div>
    );
  }

  if (mine) {
    return (
      <div className="container-x max-w-5xl py-12 sm:py-20">
        <p className="eyebrow">Registration</p>
        <h1 className="h-section mb-6"><Fancy text="Your summit pass" /></h1>
        <p className="mb-5 text-soft">You are registered with <strong className="text-ice">{mine.ticket}</strong>. <Link to={`/booking/${mine.registrationId}`} className="text-neon underline">View my booking</Link></p>
        {error && <div className="mb-4"><Alert>{error}</Alert></div>}
        <Async loading={tickets.loading} error={tickets.error} retry={tickets.reload} empty={!onSale.length} emptyText="No passes are on sale right now.">
          <div className="grid gap-5 sm:grid-cols-2">
            {onSale.map((t) => <PassCard key={t._id} pass={t} action={cardAction(t)} disabled={busy || !buyable(t) || !upgradable(t)} onSelect={() => upgrade(t)} />)}
          </div>
        </Async>
      </div>
    );
  }

  return (
    <div className="container-x badge-side py-8 lg:py-0">
      <PassBadge name={ticket?.name} />
      <div className="w-full lg:py-12">
        <Async loading={(tickets.loading && !tickets.data) || (form.loading && !form.data)} error={tickets.error || form.error} retry={() => { tickets.reload(); form.reload(); }} empty={Boolean(tickets.data) && !onSale.length} emptyText="No passes are on sale right now.">
          {form.data && (
            <RegistrationCard config={form.data} passes={onSale} paymentsOpen={paymentsOpen} ticketId={ticket?._id ?? ''} onTicket={(id) => { setTicketId(id); setError(''); }}
              busy={busy} error={error} duplicate={duplicate} ready={Boolean(legal.data)} onSubmit={submit} />
          )}
        </Async>
      </div>
    </div>
  );
}
