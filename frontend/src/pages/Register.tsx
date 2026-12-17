import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import Confirmation from '../components/Confirmation';
import { ConsentSection, NO_CONSENT, consentPayload } from '../components/Legal';
import PhoneInput, { isValidMobile } from '../components/PhoneInput';
import { Alert, Async, Field } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useFetch } from '../hooks/useFetch';
import { errorMessage, post, saveBooking } from '../services/api';
import { Pass, PassCard, RANK, STATUS_TEXT, useAutoRefresh, useMyBooking } from '../components/passes';
import type { Booking, Legal } from '../types';
import { payNow, rupees, withPrice } from '../services/payments';

export const CATEGORIES = ['Senior Professional', 'Founder / Entrepreneur', 'AI Expert / Researcher', 'Student', 'Other'] as const;

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100),
  email: z.string().trim().email('Enter a valid email'),
  mobile: z.string().min(1, 'Enter your mobile number').refine(isValidMobile, 'Enter a valid mobile number for the selected country'),
  country: z.string().trim().min(2, 'Enter your country').max(80),
  organization: z.string().trim().min(1, 'Required').max(150),
  designation: z.string().trim().min(1, 'Required').max(150),
  linkedin: z.string().trim().refine((v) => !v || /^https?:\/\/([a-z0-9-]+\.)*linkedin\.com\//i.test(v), 'Enter a full LinkedIn URL, e.g. https://www.linkedin.com/in/you'),
  category: z.enum(CATEGORIES, { error: 'Choose a category' }),
  password: z.string().min(8, 'Use at least 8 characters').max(72),
});
type Details = z.infer<typeof schema>;

const STEPS = ['Choose your pass', 'Your details', 'Confirmation'];

export default function Register() {
  const { event } = useEvent();
  const tickets = useFetch<{ paymentsOpen: boolean; passes: Pass[] }>('/passes');
  const mine = useMyBooking();
  useAutoRefresh(tickets.refresh);
  const legal = useFetch<Legal>('/legal');
  const [consent, setConsent] = useState(NO_CONSENT);
  const [consentTried, setConsentTried] = useState(false);
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [ticketId, setTicketId] = useState('');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const { register, control, handleSubmit, getValues, formState: { errors } } = useForm<Details>({ resolver: zodResolver(schema), defaultValues: { linkedin: '' } });

  const onSale = tickets.data?.passes ?? [];
  const ticket = onSale.find((t) => t._id === ticketId);
  const buyable = (t: Pass) => t.open && (!t.price || Boolean(tickets.data?.paymentsOpen));
  const go = (n: number) => {
    setStep(n);
    window.scrollTo(0, 0);
  };

  async function submit() {
    if (!(consent.acceptTerms && consent.acceptPrivacy)) return setConsentTried(true);
    setBusy(true);
    setError('');
    setDuplicate(false);
    try {
      const result = await withPrice(ticket?.price, (expectedPrice) => post<Booking & { accessToken: string }>('/registrations', { ...getValues(), ticketId, expectedPrice, ...consentPayload(consent, legal.data!) }));
      saveBooking(result.registrationId, result.accessToken);
      // A paid ticket goes to PayU's secure page; the booking is confirmed once PayU reports success.
      if (result.payment?.status === 'pending') {
        await payNow(result.registrationId, result.accessToken, result.payment.amount);
        return;
      }
      // A confirmed booking goes straight to the ticket on the booking page. Anything else keeps the status card.
      if (result.confirmed && result.registrationStatus === 'approved') {
        navigate(`/booking/${result.registrationId}`);
        return;
      }
      setBooking(result);
      go(2);
    } catch (e: any) {
      // New policy text has to be read and accepted again.
      if (e?.response?.data?.error?.code === 'POLICY_UPDATED') {
        setConsent({ ...consent, acceptTerms: false, acceptPrivacy: false });
        legal.reload();
      }
      setDuplicate(e?.response?.data?.error?.code === 'DUPLICATE_REGISTRATION');
      setError(errorMessage(e));
      tickets.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (event && !event.published) {
    return (
      <div className="container-x max-w-2xl py-20 text-center">
        <h1 className="h-section">Registration opens soon</h1>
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
  const upgradable = (t: Pass) => Boolean(mine?.passTier) && RANK.indexOf(t.tier) > RANK.indexOf(mine!.passTier as Pass['tier']);

  const cardAction = (t: Pass) => {
    if (mine) return upgradable(t) ? (buyable(t) ? `Upgrade for ${rupees(t.price)}` : 'Upgrades open soon') : 'Included in your booking';
    if (!t.open) return STATUS_TEXT[t.status];
    if (!buyable(t)) return 'Booking opens soon';
    return t.price ? 'Book Your Seat' : 'Register for Free';
  };

  return (
    <div className="container-x max-w-3xl py-10 sm:py-14">
      <p className="eyebrow">Book your seat</p>
      <h1 className="h-section mb-8">{mine ? 'Your summit pass' : 'Register for the summit'}</h1>
      <ol className="mb-8 grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={`border-t-2 pt-2 text-xs sm:text-sm ${i <= step ? 'border-neon text-white' : 'border-white/15 text-white/40'}`}>
            <span className="mr-1 text-neon">{i + 1}.</span><span className="hidden sm:inline">{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          {mine && <p className="mb-5 text-soft">You are registered with <strong className="text-white">{mine.ticket}</strong>. <Link to={`/booking/${mine.registrationId}`} className="text-neon underline">View my booking</Link></p>}
          {error && <div className="mb-4"><Alert>{error}</Alert></div>}
          <Async loading={tickets.loading} error={tickets.error} retry={tickets.reload} empty={!onSale.length} emptyText="No passes are on sale right now.">
            <div className="grid gap-5 sm:grid-cols-2">
              {onSale.map((t) => (
                <PassCard key={t._id} pass={t} action={cardAction(t)} disabled={busy || !buyable(t) || Boolean(mine && !upgradable(t))}
                  onSelect={() => (mine ? upgrade(t) : (setTicketId(t._id), setError(''), go(1)))} />
              ))}
            </div>
          </Async>
          {!mine && <p className="mt-5 text-center text-sm text-soft">Already registered? <Link to="/login?next=%2Fregister" className="text-neon underline">Log in</Link> to view or upgrade your pass.</p>}
        </>
      )}

      {step > 0 && (
        <div className="glass p-5 sm:p-8">
          {step === 1 && ticket && (
            <form noValidate onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
              <p className="text-sm sm:col-span-2">Selected: <strong>{ticket.name}</strong> · {ticket.price ? rupees(ticket.price) : 'Free'} <button type="button" className="ml-2 text-neon underline" onClick={() => go(0)}>Change</button></p>
            <Field label="Full name" error={errors.fullName?.message}><input className="input" autoComplete="name" {...register('fullName')} /></Field>
            <Field label="Email address" error={errors.email?.message}><input className="input" type="email" autoComplete="email" {...register('email')} /></Field>
            <Field label="Password (8+ characters)" error={errors.password?.message}><input className="input" type="password" autoComplete="new-password" {...register('password')} /></Field>
            <Controller name="mobile" control={control} defaultValue="" render={({ field }) => (
              <PhoneInput value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={errors.mobile?.message} />
            )} />
            <Field label="Country" error={errors.country?.message}><input className="input" autoComplete="country-name" {...register('country')} /></Field>
            <Field label="Organization" error={errors.organization?.message}><input className="input" autoComplete="organization" {...register('organization')} /></Field>
            <Field label="Current designation" error={errors.designation?.message}><input className="input" autoComplete="organization-title" {...register('designation')} /></Field>
            <Field label="LinkedIn profile (optional)" error={errors.linkedin?.message}><input className="input" type="url" placeholder="https://www.linkedin.com/in/…" {...register('linkedin')} /></Field>
            <Field label="Professional category" error={errors.category?.message}>
              <select className="input" defaultValue="" {...register('category')}>
                <option value="" disabled>Select…</option>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
              <div className="sm:col-span-2">
                <Async loading={legal.loading} error={legal.error} retry={legal.reload} empty={legal.data ? false : undefined}>
                  {legal.data && <ConsentSection legal={legal.data} values={consent} onChange={setConsent} showErrors={consentTried} />}
                </Async>
              </div>
              {error && (
                <div className="space-y-3 sm:col-span-2">
                  <Alert>{error}</Alert>
                  {duplicate && <Link className="btn-ghost" to="/login?next=%2Fregister">Log in</Link>}
                </div>
              )}
              <div className="flex flex-col-reverse gap-3 sm:col-span-2 sm:flex-row sm:justify-between">
                <button type="button" className="btn-ghost" onClick={() => go(0)}>Back</button>
                <button className="btn-primary" disabled={!legal.data || busy || !buyable(ticket)}>{busy ? 'Please wait…' : !ticket.open ? STATUS_TEXT[ticket.status] : ticket.price ? `Register and pay ${rupees(ticket.price)}` : 'Register for Free'}</button>
              </div>
            </form>
          )}

          {step === 2 && booking && (
            <>
              <Confirmation booking={booking} />
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link className="btn-primary" to={`/booking/${booking.registrationId}`}>View my booking</Link>
                <Link className="btn-ghost" to="/">Back to home</Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
