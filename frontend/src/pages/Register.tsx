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
import type { Booking, Legal, Ticket } from '../types';
import { payNow, rupees } from '../services/payments';
import { day } from '../utils/format';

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

const STEPS = ['Personal details', 'Ticket', 'Confirmation'];

export default function Register() {
  const { event } = useEvent();
  const tickets = useFetch<Ticket[]>('/tickets');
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

  // Signed-in admins receive disabled tickets too; never offer them here.
  const onSale = tickets.data?.filter((t) => t.enabled) ?? [];
  const ticket = onSale.find((t) => t._id === ticketId);
  const closed = (t: Ticket) => t.available <= 0 || new Date(t.bookingDeadline) < new Date();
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
      const result = await post<Booking & { accessToken: string }>('/registrations', { ...getValues(), ticketId, ...consentPayload(consent, legal.data!) });
      saveBooking(result.registrationId, result.accessToken);
      // A paid ticket goes to PayU's secure page; the booking is confirmed once PayU reports success.
      if (result.payment?.status === 'pending') {
        await payNow(result.registrationId, result.accessToken);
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
      tickets.reload();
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

  return (
    <div className="container-x max-w-3xl py-10 sm:py-14">
      <p className="eyebrow">Book your seat</p>
      <h1 className="h-section mb-8">Register for the summit</h1>
      <ol className="mb-8 grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={`border-t-2 pt-2 text-xs sm:text-sm ${i <= step ? 'border-neon text-white' : 'border-white/15 text-white/40'}`}>
            <span className="mr-1 text-neon">{i + 1}.</span><span className="hidden sm:inline">{s}</span>
          </li>
        ))}
      </ol>

      <div className="glass p-5 sm:p-8">
        {step === 0 && (
          <form noValidate onSubmit={handleSubmit(() => go(1))} className="grid gap-4 sm:grid-cols-2">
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
            <div className="sm:col-span-2"><button className="btn-primary w-full sm:w-auto">Continue to tickets</button></div>
          </form>
        )}

        {step === 1 && (
          <div>
            <Async loading={tickets.loading} error={tickets.error} retry={tickets.reload} empty={!onSale.length} emptyText="No tickets are on sale right now.">
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Ticket">
                {onSale.map((t) => (
                  <label key={t._id} className={`flex cursor-pointer flex-col rounded-xl border p-4 transition ${ticketId === t._id ? 'border-neon bg-neon/10' : 'border-white/10'} ${closed(t) ? 'cursor-not-allowed opacity-50' : 'hover:border-neon/60'}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display font-semibold">{t.name}{legal.data?.paidRegistrationEnabled && t.price ? <span className="ml-2 text-neon">{rupees(t.price)}</span> : null}</span>
                      <input type="radio" name="ticket" className="h-5 w-5 accent-[#00D9FF]" checked={ticketId === t._id} disabled={closed(t)} onChange={() => setTicketId(t._id)} />
                    </span>
                    <ul className="mt-3 list-inside list-disc text-sm text-soft">{t.benefits.map((b) => <li key={b}>{b}</li>)}</ul>
                    <span className="mt-3 text-xs text-white/50">
                      {t.available <= 0 ? 'Sold out' : new Date(t.bookingDeadline) < new Date() ? 'Booking closed' : `${t.available} seats available · book by ${day(t.bookingDeadline)}`}
                    </span>
                  </label>
                ))}
              </div>
            </Async>
            <div className="mt-6">
              <Async loading={legal.loading} error={legal.error} retry={legal.reload} empty={legal.data ? false : undefined}>
                {legal.data && <ConsentSection legal={legal.data} values={consent} onChange={setConsent} showErrors={consentTried} />}
              </Async>
            </div>
            {error && (
              <div className="mt-4 space-y-3">
                <Alert>{error}</Alert>
                {duplicate && <Link className="btn-ghost" to="/login">Log in</Link>}
              </div>
            )}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
              <button className="btn-ghost" onClick={() => go(0)}>Back</button>
              <button className="btn-primary" disabled={!ticket || !legal.data || busy} onClick={submit}>
                {busy ? 'Please wait…' : legal.data?.paidRegistrationEnabled && ticket?.price ? `Register and pay ${rupees(ticket.price)}` : 'Register'}
              </button>
            </div>
          </div>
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
    </div>
  );
}
