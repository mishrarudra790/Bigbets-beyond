import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import PasswordInput from '../components/PasswordInput';
import { Alert, Fancy, Field } from '../components/ui';
import { errorMessage, post } from '../services/api';

const Shell = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="aurora">
    <div className="container-x max-w-xl py-14 sm:py-24">
      <p className="eyebrow">Your account</p>
      <h1 className="h-section mb-8"><Fancy text={title} /></h1>
      <div className="glass p-5 sm:p-8">{children}</div>
    </div>
  </div>
);

/** Asks for the email address. The answer is the same whether or not an account exists. */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError('Enter a valid email address.');
    setBusy(true);
    setError('');
    try { setDone((await post<{ message: string }>('/registrations/forgot-password', { email: address })).message); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <Shell title="Forgot Your Password?">
      {done ? (
        <div className="space-y-4 text-center">
          <Alert tone="success">{done}</Alert>
          <Link to="/login" className="btn-ghost w-full">Back to Login</Link>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="space-y-4">
          <p className="text-sm text-soft">Enter your registered email address to receive a secure password reset link.</p>
          <Field label="Registered Email Address"><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {error && <Alert>{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send Reset Link'}</button>
          <p className="text-center text-sm"><Link to="/login" className="inline-block py-2.5 text-neon underline">Back to Login</Link></p>
        </form>
      )}
    </Shell>
  );
}

const tokenFrom = (hash: string) => /^#token=([a-f0-9]{64})$/.exec(hash)?.[1] ?? '';

const STRENGTH = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
/** A guide only: the rule is 8 to 72 characters. Longer and more varied scores higher. */
function strength(p: string) {
  if (p.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  return 1 + Number(p.length >= 12) + Number(kinds >= 3) + Number(p.length >= 16 || kinds === 4);
}

/** The page behind the emailed link. The link works once; signing in again is needed afterwards. */
export function ResetPassword() {
  const { hash } = useLocation();
  const [token] = useState(() => tokenFrom(hash));
  const [link, setLink] = useState<'checking' | 'good' | 'bad'>(token ? 'checking' : 'bad');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    // If the check itself cannot be made, the form is shown and the server decides on submit.
    if (token) post<{ valid: boolean }>('/registrations/reset-password/check', { token }).then((r) => setLink(r.valid ? 'good' : 'bad'), () => setLink('good'));
  }, [token]);
  const score = strength(password);
  const rules: [string, boolean][] = [['At least 8 characters', password.length >= 8], ['No more than 72 characters', password.length > 0 && password.length <= 72], ['Both passwords match', password.length > 0 && password === again]];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8 || password.length > 72) return setError('Use 8 to 72 characters.');
    if (password !== again) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    try { await post('/registrations/reset-password', { token, password }); setDone(true); } catch (err: any) {
      if (err?.response?.data?.error?.code === 'INVALID_RESET') setLink('bad');
      else setError(errorMessage(err));
    } finally { setBusy(false); }
  }
  return (
    <Shell title="Reset your password">
      {done ? (
        <div className="space-y-4 text-center">
          <Alert tone="success">Your password has been reset successfully.</Alert>
          <Link to="/login" className="btn-primary w-full">Back to Login</Link>
        </div>
      ) : link === 'bad' ? (
        <div className="space-y-4 text-center">
          <Alert>This password reset link is invalid or has expired. Please request a new link.</Alert>
          <Link to="/forgot-password" className="btn-primary w-full">Request New Link</Link>
        </div>
      ) : link === 'checking' ? (
        <p role="status" className="text-center text-soft">Checking your link…</p>
      ) : (
        <form noValidate onSubmit={submit} className="space-y-4">
          <Field label="New Password"><PasswordInput required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {password && (
            <div aria-live="polite">
              <div className="flex gap-1" aria-hidden>{[1, 2, 3, 4].map((n) => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= score ? 'bg-neon' : 'bg-line'}`} />)}</div>
              <p className="mt-1 text-xs text-soft">Password strength: {STRENGTH[score]}</p>
            </div>
          )}
          <Field label="Confirm New Password"><PasswordInput required minLength={8} maxLength={72} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
          <ul className="space-y-1 text-sm text-soft" aria-label="Password requirements">{rules.map(([text, met]) => <li key={text} className={met ? 'text-neon' : ''}><span aria-hidden>{met ? '✓' : '○'}</span> {text}<span className="sr-only">{met ? ' (done)' : ' (not yet)'}</span></li>)}</ul>
          {error && <Alert>{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Reset Password'}</button>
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
