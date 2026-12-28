import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ConsentSection, NO_CONSENT, consentPayload } from '../components/Legal';
import { Pass, PassCard, RANK, STATUS_TEXT, useAutoRefresh, useMyBooking } from '../components/passes';
import PhoneInput, { isValidMobile } from '../components/PhoneInput';
import { Alert, Field, Spinner } from '../components/ui';
import { useFetch } from '../hooks/useFetch';
import { errorMessage, get, post, saveBooking } from '../services/api';
import { payNow, rupees, withPrice } from '../services/payments';
import type { Legal } from '../types';

const STORE = 'pass-invite'; // kept for this tab, so signing in does not lose the invitation
const EMPTY = { fullName: '', email: '', organization: '', designation: '', companyWebsite: '', linkedin: '', password: '' };
interface Invitation { pass: Pass; email: string; name: string; used: boolean; paymentsOpen: boolean }

/** The private booking page behind an invitation link: only the invited pass is shown. */
export default function Invite() {
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [key] = useState(() => (hash.startsWith('#key=') ? hash.slice(5) : sessionStorage.getItem(STORE) ?? ''));
  const headers = { 'X-Pass-Invite': key };
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [problem, setProblem] = useState(key ? '' : 'This page needs an invitation link. Open the full link you were sent.');
  const [values, setValues] = useState(EMPTY);
  const [mobile, setMobile] = useState('');
  const [consent, setConsent] = useState(NO_CONSENT);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const legal = useFetch<Legal>('/legal');
  const mine = useMyBooking();

  useEffect(() => {
    // Private page: ask search engines to leave it alone.
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex,nofollow' });
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  useEffect(() => {
    if (!key) return;
    sessionStorage.setItem(STORE, key);
    if (hash) navigate(pathname, { replace: true });
    get<Invitation>('/passes/invite', { headers }).then((i) => {
      setInvite(i);
      setValues((v) => ({ ...v, email: i.email, fullName: i.name }));
    }, (e) => setProblem(errorMessage(e)));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Price and status changes reach an open page; the typed details stay as they are.
  const refresh = useCallback(() => {
    if (key) get<Invitation>('/passes/invite', { headers: { 'X-Pass-Invite': key } }).then(setInvite, (e) => { if (e?.response?.status === 403) setProblem(errorMessage(e)); });
  }, [key]);
  useAutoRefresh(refresh);

  const set = (name: keyof typeof EMPTY) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setDuplicate(false);
    if (!isValidMobile(mobile)) return setError('Enter a valid phone number.');
    if (!(consent.acceptTerms && consent.acceptPrivacy)) return setTried(true);
    setBusy(true);
    try {
      const r = await withPrice(invite!.pass.price, (expectedPrice) => post<{ registrationId: string; accessToken: string; paymentDue: boolean }>('/passes/invite/register', { ...values, mobile, expectedPrice, ...consentPayload(consent, legal.data!) }, { headers }));
      saveBooking(r.registrationId, r.accessToken);
      if (r.paymentDue) await payNow(r.registrationId, r.accessToken, invite!.pass.price);
      else navigate(`/booking/${r.registrationId}`);
    } catch (err: any) {
      setDuplicate(err?.response?.data?.error?.code === 'DUPLICATE_REGISTRATION');
      setError(errorMessage(err));
      setBusy(false);
      refresh();
    }
  }

  async function upgrade() {
    setError('');
    setBusy(true);
    try {
      const { amount } = await withPrice(invite!.pass.price, (expectedPrice) => post<{ amount: number }>('/passes/upgrade', { tier: invite!.pass.tier, expectedPrice, ...(values.companyWebsite ? { companyWebsite: values.companyWebsite } : {}) }, { headers: { ...headers, 'X-Registration-Id': mine!.registrationId, 'X-Access-Token': mine!.token } }));
      await payNow(mine!.registrationId, mine!.token, amount);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      refresh();
    }
  }

  if (problem) return <div className="container-x max-w-xl py-16"><Alert>{problem}</Alert></div>;
  if (!invite) return <Spinner />;
  const { pass } = invite;
  const unavailable = !pass.open ? `This pass cannot be booked at the moment: ${STATUS_TEXT[pass.status]}.` : pass.price && !invite.paymentsOpen ? 'Paid entry is closed at the moment. Please contact the organisers.' : '';
  const canUpgrade = Boolean(mine?.passTier) && RANK.indexOf(pass.tier) > RANK.indexOf(mine!.passTier as Pass['tier']);

  return (
    <div className="container-x max-w-4xl py-10 sm:py-14">
      <p className="eyebrow">Private invitation</p>
      <h1 className="h-section mb-8">Your exclusive pass</h1>
      <div className="grid items-start gap-6 md:grid-cols-[18rem_1fr]">
        <PassCard pass={pass} />
        <div className="glass p-5 sm:p-8">
          {mine ? (
            canUpgrade && !unavailable ? (
              <div className="space-y-4">
                <p className="text-soft">You are signed in with <strong className="text-ice">{mine.ticket}</strong>. Upgrade it to this pass; your current pass stays valid until the payment succeeds.</p>
                <Field label="Company website (optional)"><input className="input" value={values.companyWebsite} onChange={set('companyWebsite')} /></Field>
                {error && <Alert>{error}</Alert>}
                <button className="btn-primary w-full" disabled={busy} onClick={upgrade}>{busy ? 'Please wait…' : `Upgrade and pay ${rupees(pass.price)}`}</button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-soft">{unavailable || 'Your booking already includes this.'}</p>
                <Link to={`/booking/${mine.registrationId}`} className="btn-primary w-full">View my booking</Link>
              </div>
            )
          ) : invite.used ? (
            <div className="space-y-4">
              <p className="text-soft">This invitation has already been used to book. Sign in to see the booking or finish the payment.</p>
              <Link to="/login" className="btn-primary w-full">Sign In</Link>
            </div>
          ) : unavailable ? <Alert>{unavailable}</Alert> : (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name"><input className="input" required minLength={2} maxLength={100} autoComplete="name" value={values.fullName} onChange={set('fullName')} /></Field>
              <Field label="Email address"><input className="input" type="email" required autoComplete="email" readOnly={Boolean(invite.email)} value={values.email} onChange={set('email')} /></Field>
              <div className="sm:col-span-2"><PhoneInput label="Phone number" value={mobile} onChange={setMobile} /></div>
              <Field label="Company or startup name"><input className="input" required maxLength={150} autoComplete="organization" value={values.organization} onChange={set('organization')} /></Field>
              <Field label="Designation"><input className="input" required maxLength={150} autoComplete="organization-title" value={values.designation} onChange={set('designation')} /></Field>
              <Field label="Company website"><input className="input" required placeholder="www.yourcompany.com" value={values.companyWebsite} onChange={set('companyWebsite')} /></Field>
              <Field label="LinkedIn profile"><input className="input" type="url" required placeholder="https://www.linkedin.com/in/…" value={values.linkedin} onChange={set('linkedin')} /></Field>
              <Field label="Password (8+ characters)" hint="To sign in to your booking later."><input className="input" type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={values.password} onChange={set('password')} /></Field>
              <div className="sm:col-span-2">{legal.data ? <ConsentSection legal={legal.data} values={consent} onChange={setConsent} showErrors={tried} /> : <Spinner />}</div>
              {error && (
                <div className="space-y-3 sm:col-span-2">
                  <Alert>{error}</Alert>
                  {duplicate && <Link className="btn-ghost" to={`/login?next=${encodeURIComponent(pathname)}`}>Log in and upgrade</Link>}
                </div>
              )}
              <button className="btn-primary sm:col-span-2" disabled={busy || !legal.data}>{busy ? 'Please wait…' : pass.price ? `Continue to payment · ${rupees(pass.price)}` : 'Get my pass'}</button>
              <p className="text-xs text-soft sm:col-span-2">You will pay on PayU's secure page. No card or UPI details are entered on this website.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
