import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import PasswordInput from '../PasswordInput';
import PhoneInput, { isValidMobile } from '../PhoneInput';
import { Pass, STATUS_TEXT } from '../passes';
import { Alert, Field } from '../ui';
import { rupees } from '../../services/payments';
import { RegistrationFormConfig, Values, validate } from './types';

export interface SubmitPayload { values: Values; communication: boolean }
interface Props {
  config: RegistrationFormConfig;
  passes: Pass[];
  paymentsOpen: boolean;
  ticketId: string;
  onTicket: (id: string) => void;
  busy?: boolean;
  error?: string;
  duplicate?: boolean;
  ready?: boolean;
  /** The admin's preview: the same card, but nothing can be sent. */
  preview?: boolean;
  onSubmit?: (p: SubmitPayload) => void;
  loginHref?: string;
}

/** The compact, centred sign-up card: pass, name, email, password and whatever extra fields the Super Admin enabled. */
export default function RegistrationCard({ config, passes, paymentsOpen, ticketId, onTicket, busy = false, error = '', duplicate = false, ready = true, preview = false, onSubmit, loginHref = '/login' }: Props) {
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [agree, setAgree] = useState(false);
  const [updates, setUpdates] = useState(false);
  const [tried, setTried] = useState(false);
  const set = (name: string, value: string) => setValues((v) => ({ ...v, [name]: value }));

  const ticket = passes.find((p) => p._id === ticketId) ?? passes[0];
  const paid = Boolean(ticket?.price);
  const buyable = (p: Pass) => p.open && (!p.price || paymentsOpen);
  const shown = config.fields.filter((f) => f.mode !== 'hidden');

  function submit(e: FormEvent) {
    e.preventDefault();
    if (preview || !ticket) return;
    setTried(true);
    const found = validate(values, config.fields, paid, isValidMobile);
    setErrors(found);
    if (Object.keys(found).length || !agree) return;
    onSubmit?.({ values, communication: updates });
  }

  const label = (key: string, base: string, mode: string) => `${base}${mode === 'optional' ? ' (optional)' : ''}`;
  const buttonText = !ticket ? 'Register' : !ticket.open ? STATUS_TEXT[ticket.status] : !buyable(ticket) ? 'Booking opens soon' : paid ? config.paidButton : config.freeButton;

  return (
    <form noValidate onSubmit={submit} className="mx-auto w-full max-w-md rounded-3xl border border-line/70 bg-slate2 p-5 shadow-[var(--shadow-lift)] sm:p-7" aria-label="Registration">
      <div className="mb-5 text-center">
        <h1 className="font-display text-2xl font-bold leading-tight text-ice sm:text-[1.7rem]">{config.title}</h1>
        {config.description && <p className="mt-1.5 text-sm text-soft">{config.description}</p>}
      </div>

      {passes.length > 1 && (
        <fieldset className="mb-4">
          <legend className="label">Your pass</legend>
          <div className="grid grid-cols-2 gap-2">
            {passes.map((p) => {
              const on = p._id === ticket?._id;
              return (
                <label key={p._id} className={`flex cursor-pointer flex-col rounded-xl border px-3 py-2.5 transition ${on ? 'border-electric bg-electric/[0.06] ring-1 ring-electric' : 'border-line bg-navy/40 hover:border-neon/60'} ${buyable(p) ? '' : 'opacity-70'}`}>
                  <input type="radio" name="pass" className="sr-only" checked={on} onChange={() => onTicket(p._id)} />
                  <span className="text-sm font-semibold text-ice">{p.name}</span>
                  <span className="font-display text-lg font-bold text-neon">{p.price ? rupees(p.price) : '₹0 · Free'}</span>
                  {!p.open && <span className="text-xs font-semibold text-soft">{STATUS_TEXT[p.status]}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {passes.length === 1 && ticket && <p className="mb-4 rounded-xl border border-line bg-navy/40 px-3 py-2 text-sm"><b>{ticket.name}</b> · {ticket.price ? rupees(ticket.price) : 'Free'}</p>}

      <div className="space-y-3.5">
        <Field label="Full name" error={errors.fullName}><input className="input" autoComplete="name" value={values.fullName ?? ''} onChange={(e) => set('fullName', e.target.value)} aria-invalid={Boolean(errors.fullName)} /></Field>
        <Field label="Email address" error={errors.email}><input className="input" type="email" inputMode="email" autoComplete="email" value={values.email ?? ''} onChange={(e) => set('email', e.target.value)} aria-invalid={Boolean(errors.email)} /></Field>
        <Field label="Password (8+ characters)" error={errors.password}><PasswordInput autoComplete="new-password" value={values.password ?? ''} onChange={(e) => set('password', e.target.value)} aria-invalid={Boolean(errors.password)} /></Field>
        {shown.map((f) => {
          if (f.key === 'mobile') {
            const need = f.mode === 'required' || paid;
            return <PhoneInput key={f.key} value={values.mobile ?? ''} onChange={(v) => set('mobile', v)} error={errors.mobile} label={need ? (paid && f.mode !== 'required' ? 'Mobile number (needed for payment)' : 'Mobile number') : 'Mobile number (optional)'} />;
          }
          if (f.key === 'category') {
            return (
              <Field key={f.key} label={label(f.key, f.label, f.mode)} error={errors.category}>
                <select className="input" value={values.category ?? ''} onChange={(e) => set('category', e.target.value)}>
                  <option value="">Select…</option>{config.categories.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
            );
          }
          return (
            <Field key={f.key} label={label(f.key, f.label, f.mode)} error={errors[f.key]}>
              <input className="input" type={f.key === 'linkedin' ? 'url' : 'text'} placeholder={f.key === 'linkedin' ? 'https://www.linkedin.com/in/…' : undefined} autoComplete={f.key === 'country' ? 'country-name' : f.key === 'organization' ? 'organization' : f.key === 'designation' ? 'organization-title' : undefined}
                value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
            </Field>
          );
        })}
      </div>

      <div className="mt-4 space-y-2">
        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${tried && !agree ? 'border-red-400/70' : 'border-line'}`}>
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#2057A6]" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-invalid={tried && !agree} />
          <span>I agree to the <Link to="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-neon underline underline-offset-2">Terms &amp; Conditions</Link> and <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-neon underline underline-offset-2">Privacy Policy</Link>. <span aria-hidden>*</span></span>
        </label>
        {tried && !agree && <p role="alert" className="text-xs text-red-700">Please accept the Terms &amp; Conditions and Privacy Policy to continue.</p>}
        <label className="flex cursor-pointer items-start gap-3 px-3 text-xs text-soft">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#2057A6]" checked={updates} onChange={(e) => setUpdates(e.target.checked)} />
          <span>Send me event updates and announcements (optional)</span>
        </label>
      </div>

      {error && (
        <div className="mt-4 space-y-2">
          <Alert>{error}</Alert>
          {duplicate && <Link className="btn-ghost w-full" to={loginHref}>Log in</Link>}
        </div>
      )}
      <button className="btn-primary mt-5 min-h-[50px] w-full text-base" disabled={preview ? false : !ready || busy || !ticket || !buyable(ticket)} type={preview ? 'button' : 'submit'} title={preview ? 'Preview only' : undefined}>
        {busy ? 'Please wait…' : buttonText}
      </button>
      {!preview && <p className="mt-2 text-center text-sm text-soft">Already registered? <Link to={loginHref} className="inline-block px-1 py-3 font-semibold text-neon underline">Log in</Link></p>}
    </form>
  );
}
