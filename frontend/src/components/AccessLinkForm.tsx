import { FormEvent, useState } from 'react';
import { errorMessage, post } from '../services/api';
import { Alert, Field } from './ui';

export default function AccessLinkForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const data = await post<{ message: string }>('/registrations/access-link', { email });
      setResult({ tone: 'success', text: data.message });
    } catch (err) {
      setResult({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Registration email">
        <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Email me my booking link'}</button>
      {result && <Alert tone={result.tone}>{result.text}</Alert>}
    </form>
  );
}
