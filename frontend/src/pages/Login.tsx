import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PasswordInput from '../components/PasswordInput';
import { Alert, Field } from '../components/ui';
import { errorMessage, post, saveBooking } from '../services/api';

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { registrationId, accessToken } = await post<{ registrationId: string; accessToken: string }>('/registrations/login', { email, password });
      saveBooking(registrationId, accessToken);
      // The token goes in the fragment so login still works when browser storage is blocked.
      const next = params.get('next') ?? '';
      // Only pages of this website may be named as the place to return to.
      navigate(next === 'rooms' ? '/#rooms' : /^\/(?![\/\\])/.test(next) ? next : `/booking/${registrationId}#token=${accessToken}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="aurora">
    <div className="container-x max-w-md py-14 sm:py-20">
      <img src="/logo-mark.webp" alt="" width={320} height={206} className="mx-auto mb-6 h-20 w-auto" />
      <p className="eyebrow text-center">Participants</p>
      <h1 className="h-section mb-8 text-center">Log in</h1>
      <form onSubmit={submit} className="glass space-y-4 p-5 sm:p-8">
        <Field label="Email address">
          <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <Alert>{error}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <p className="text-center text-sm"><Link className="text-neon underline" to="/forgot-password">Forgot your password?</Link></p>
        <p className="text-center text-sm text-soft">Not registered yet? <Link className="text-neon underline" to="/register">Register</Link></p>
      </form>
    </div>
    </div>
  );
}
