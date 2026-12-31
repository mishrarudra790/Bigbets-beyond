import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import PasswordInput from '../components/PasswordInput';
import { Alert, ArrowOut, Fancy, Field } from '../components/ui';
import PassBadge from '../components/PassBadge';
import { comeBack } from '../components/startups/comeBack';
import { useSite } from '../context/SiteContext';
import { errorMessage, eventPass, keepEventPass, post, saveBooking } from '../services/api';

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const { site } = useSite();
  const event = site.mode === 'event';
  // Already signed in to the event on screen: there is nothing to type.
  const pass = event && site.event ? eventPass(site.event.slug) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { registrationId, accessToken, eventPass } = await post<{ registrationId?: string; accessToken?: string; eventPass?: { slug: string; code: string; token: string } }>('/registrations/login', { email, password });
      if (registrationId && accessToken) saveBooking(registrationId, accessToken);
      const back = comeBack();
      if (back && (eventPass || registrationId)) {
        if (eventPass) keepEventPass(eventPass.slug, eventPass);
        return navigate(back);
      }
      if (eventPass) {
        keepEventPass(eventPass.slug, eventPass);
        // While that event is on, logging in leads to it.
        return navigate(`/events/${eventPass.slug}/pass/${eventPass.code}`);
      }
      if (!registrationId) {
        setSignedIn(true);
        return setBusy(false);
      }
      // The token goes in the fragment so login still works when browser storage is blocked.
      const next = params.get('next') ?? '';
      // Only pages of this website may be named as the place to return to.
      navigate(next === 'rooms' ? '/#rooms' : /^\/(?![\/\\])/.test(next) ? next : `/booking/${registrationId}#token=${accessToken}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (pass && !busy) return <Navigate to={`/events/${site.event!.slug}/pass/${pass.code}`} replace />;

  return (
    <div className={event ? 'container-x flex justify-center py-8' : 'container-x badge-side py-8 lg:py-0'}>
      {!event && <PassBadge />}
      <div className="w-full max-w-xl lg:py-14">
        <p className="eyebrow">Participant access</p>
        <h1 className="h-section"><Fancy text="Welcome back" /></h1>
        <p className="mb-8 mt-4 text-soft">{event ? 'Sign in with the email you used to register to open your registration.' : 'Sign in with the email you used to register to manage your pass and enter the summit.'}</p>
        <form onSubmit={submit} className="space-y-5">
          <Field label="Email address">
            <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password">
            <PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <p className="!mt-1 text-right text-sm"><Link className="inline-block py-2.5 text-neon underline underline-offset-4" to="/forgot-password">Forgot Password?</Link></p>
          {error && <Alert>{error}</Alert>}
          {signedIn && <Alert tone="success">Your email and password are correct. You have no registration for what is open right now.</Alert>}
          <button className="btn-white w-full" disabled={busy}>{busy ? 'Logging in…' : <>Log in<ArrowOut /></>}</button>
          <p className="text-sm text-soft">Not registered yet? <Link className="inline-block py-2.5 text-neon underline underline-offset-4" to="/register">Register</Link></p>
        </form>
      </div>
    </div>
  );
}
