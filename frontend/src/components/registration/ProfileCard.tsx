import { FormEvent, useEffect, useState } from 'react';
import { Alert, Field } from '../ui';
import PhoneInput, { isValidMobile } from '../PhoneInput';
import { api, errorMessage, tokenHeader } from '../../services/api';
import { useFetch } from '../../hooks/useFetch';
import type { Booking } from '../../types';
import { FieldKey, RegistrationFormConfig, Values } from './types';

/** "Complete your profile": the optional details that are no longer asked at sign-up. Every one of them can be skipped. */
export default function ProfileCard({ booking, token, onSaved }: { booking: Booking & { profile?: Values }; token: string; onSaved?: () => void }) {
  const form = useFetch<RegistrationFormConfig>('/registration-form');
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { setValues(booking.profile ?? {}); }, [booking.profile]);

  // Fields switched off for the profile are not shown. A field the Super Admin still asks at sign-up stays editable here too.
  const fields = (form.data?.fields ?? []).filter((f) => f.profile || f.mode !== 'hidden');
  if (!fields.length || !form.data) return null;
  const done = fields.filter((f) => (values[f.key] ?? '').trim()).length;
  const set = (key: FieldKey, v: string) => { setSaved(false); setValues((x) => ({ ...x, [key]: v })); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    for (const f of fields) {
      const v = (values[f.key] ?? '').trim();
      if (!v) continue;
      if (f.key === 'mobile' && !isValidMobile(v)) found.mobile = 'Enter a valid mobile number for the selected country';
      if (f.key === 'linkedin' && !/^https?:\/\/([a-z0-9-]+\.)*linkedin\.com\//i.test(v)) found.linkedin = 'Enter a full LinkedIn URL, e.g. https://www.linkedin.com/in/you';
      if (f.key === 'country' && v.length < 2) found.country = 'Enter your country';
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setError('');
    try {
      await api.put(`/registrations/${booking.registrationId}/profile`, Object.fromEntries(fields.map((f) => [f.key, (values[f.key] ?? '').trim()])), tokenHeader(token));
      setSaved(true);
      onSaved?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="profile-title" className="rounded-2xl border border-line/70 bg-slate2 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="profile-title" className="font-display text-xl font-semibold">{form.data.profileTitle}</h2>
          {form.data.profileDescription && <p className="mt-1 text-sm text-soft">{form.data.profileDescription}</p>}
        </div>
        <span className="rounded-full bg-electric/10 px-3 py-1 text-xs font-semibold text-electric">{done} of {fields.length} added</span>
      </div>
      <form noValidate onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => f.key === 'mobile' ? (
          <div key={f.key}><PhoneInput value={values.mobile ?? ''} onChange={(v) => set('mobile', v)} error={errors.mobile} label="Mobile number" /></div>
        ) : f.key === 'category' ? (
          <Field key={f.key} label={f.label}>
            <select className="input" value={values.category ?? ''} onChange={(e) => set('category', e.target.value)}>
              <option value="">Select…</option>{form.data!.categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        ) : (
          <Field key={f.key} label={f.label} error={errors[f.key]}>
            <input className="input" type={f.key === 'linkedin' ? 'url' : 'text'} placeholder={f.key === 'linkedin' ? 'https://www.linkedin.com/in/…' : undefined} value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
          </Field>
        ))}
        {error && <div className="sm:col-span-2"><Alert>{error}</Alert></div>}
        {saved && <div className="sm:col-span-2"><Alert tone="success">Profile saved. Thank you.</Alert></div>}
        <div className="sm:col-span-2"><button className="btn-primary w-full sm:w-auto" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></div>
      </form>
    </section>
  );
}
