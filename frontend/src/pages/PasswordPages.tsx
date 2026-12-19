import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import PasswordInput from '../components/PasswordInput';
import { Alert, Field } from '../components/ui';
import { errorMessage, post } from '../services/api';

const Shell = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="aurora">
    <div className="container-x max-w-md py-12 sm:py-20">
      <h1 className="h-section mb-6 text-center">{title}</h1>
      <div className="rounded-3xl border border-line/70 bg-slate2 p-5 shadow-[var(--shadow-lift)] sm:p-7">{children}</div>
    </div>
  </div>
);

/** Asks for the email address. The answer is the same whether or not an account exists. */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await post('/registrations/forgot-password', { email }); setDone(true); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <Shell title="Forgot your password?">
      {done ? (
        <div className="space-y-4 text-center">
          <Alert tone="success">If an account exists for that email, we have sent a password reset link. It works once and expires in one hour.</Alert>
          <Link to="/login" className="btn-ghost w-full">Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-soft">Enter the email address you registered with and we will send you a link to choose a new password.</p>
          <Field label="Email address"><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {error && <Alert>{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          <p className="text-center text-sm"><Link to="/login" className="text-neon underline">Back to log in</Link></p>
        </form>
      )}
    </Shell>
  );
}

const tokenFrom = (hash: string) => /^#token=([a-f0-9]{64})$/.exec(hash)?.[1] ?? '';

/** The page behind the emailed link. The link works once; signing in again is needed afterwards on every device. */
export function ResetPassword() {
  const { hash } = useLocation();
  const [token] = useState(() => tokenFrom(hash));
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== again) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    try { await post('/registrations/reset-password', { token, password }); setDone(true); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  if (!token) return <Shell title="Reset your password"><Alert>This link is incomplete. Open the full link from your email, or ask for a new one.</Alert><Link to="/forgot-password" className="btn-ghost mt-4 w-full">Ask for a new link</Link></Shell>;
  return (
    <Shell title="Choose a new password">
      {done ? (
        <div className="space-y-4 text-center">
          <Alert tone="success">Your password has been changed. You have been signed out everywhere, so please log in again.</Alert>
          <Link to="/login" className="btn-primary w-full">Log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password (8+ characters)"><PasswordInput required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Field label="Repeat the new password"><PasswordInput required minLength={8} maxLength={72} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
          {error && <Alert>{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
        </form>
      )}
    </Shell>
  );
}

/** Confirms the email address from the link in the verification email. */
export function VerifyEmail() {
  const { hash } = useLocation();
  const [token] = useState(() => tokenFrom(hash));
  const [state, setState] = useState<'working' | 'ok' | 'error'>(token ? 'working' : 'error');
  const [error, setError] = useState(token ? '' : 'This link is incomplete. Open the full link from your email.');
  const started = useRef(false);
  // The link works once, so it must be used exactly once even when the page renders twice in development.
  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    post('/registrations/verify-email', { token }).then(() => setState('ok'), (e) => { setError(errorMessage(e)); setState('error'); });
  }, [token]);
  return (
    <Shell title="Email verification">
      {state === 'working' && <p className="text-center text-soft">Verifying…</p>}
      {state === 'ok' && <div className="space-y-4 text-center"><Alert tone="success">Your email address is verified. Thank you.</Alert><Link to="/login" className="btn-primary w-full">Go to my ticket</Link></div>}
      {state === 'error' && <div className="space-y-4"><Alert>{error}</Alert><Link to="/login" className="btn-ghost w-full">Log in to ask for a new link</Link></div>}
    </Shell>
  );
}
