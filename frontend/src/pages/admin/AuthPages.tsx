import { zodResolver } from '@hookform/resolvers/zod';
import { ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate } from 'react-router-dom';
import { z } from 'zod';
import { Alert, Field } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { errorMessage, post } from '../../services/api';

const Shell = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex min-h-screen items-center justify-center aurora p-4">
    <div className="glass w-full max-w-sm p-7">
      <img src="/logo-mark.png" alt="Beyond" width={320} height={206} className="mb-5 h-16 w-auto" />
      <p className="eyebrow">AI Summit 2027 · Admin</p>
      <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
      {children}
      <Link to="/" className="mt-6 block text-center text-sm text-white/50 hover:text-neon">← Back to website</Link>
    </div>
  </div>
);

const loginSchema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });

export function AdminLogin() {
  const { user, login } = useAuth();
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  if (user) return <Navigate to="/admin/dashboard" replace />;
  return (
    <Shell title="Sign in">
      <form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { setError(''); try { await login(v.email, v.password); } catch (e) { setError(errorMessage(e)); } })}>
        <Field label="Email" error={errors.email?.message}><input className="input" type="email" autoComplete="username" {...register('email')} /></Field>
        <Field label="Password" error={errors.password?.message}><input className="input" type="password" autoComplete="current-password" {...register('password')} /></Field>
        {error && <Alert>{error}</Alert>}
        <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</button>
        <Link to="/admin/forgot-password" className="block text-center text-sm text-neon">Forgot password?</Link>
      </form>
    </Shell>
  );
}

function SimpleForm({ title, label, type, button, send }: { title: string; label: string; type: string; button: string; send: (value: string) => Promise<{ message: string }> }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  return (
    <Shell title={title}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            setResult({ tone: 'success', text: (await send(value)).message });
          } catch (err) {
            setResult({ tone: 'error', text: errorMessage(err) });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={label}><input className="input" required type={type} minLength={type === 'password' ? 10 : undefined} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        {result && <Alert tone={result.tone}>{result.text}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{button}</button>
        <Link to="/admin/login" className="block text-center text-sm text-neon">Go to sign in</Link>
      </form>
    </Shell>
  );
}

export const ForgotPassword = () => (
  <SimpleForm title="Forgot password" label="Admin email" type="email" button="Send reset link" send={(email) => post('/auth/forgot-password', { email })} />
);

export function ResetPassword() {
  const [token] = useState(() => window.location.hash.replace('#token=', ''));
  return <SimpleForm title="Set a new password" label="New password (10+ characters)" type="password" button="Update password" send={(password) => post('/auth/reset-password', { token, password })} />;
}
