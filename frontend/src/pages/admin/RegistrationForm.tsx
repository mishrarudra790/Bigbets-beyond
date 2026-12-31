import { BASE } from '../../services/base';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHead } from '../../components/admin';
import { Pass, STATUS_TEXT } from '../../components/passes';
import RegistrationCard from '../../components/registration/RegistrationCard';
import type { FieldMode, RegistrationFormConfig } from '../../components/registration/types';
import { Alert, Field, Spinner } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { rupees } from '../../services/payments';

const MODES: [FieldMode, string][] = [['required', 'Required'], ['optional', 'Optional'], ['hidden', 'Hidden']];
const FIXED = ['Full name', 'Email address', 'Password (8+ characters)', 'Terms & Conditions and Privacy Policy consent'];

/** Registration Form Settings: what the public sign-up asks, what moves to "Complete your profile", and how it reads. */
export default function RegistrationFormAdmin() {
  const passes = useFetch<{ paymentsOpen: boolean; passes: Pass[] }>('/passes');
  const [draft, setDraft] = useState<RegistrationFormConfig | null>(null);
  const [published, setPublished] = useState<RegistrationFormConfig | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ticketId, setTicketId] = useState('');
  useEffect(() => {
    api.get('/admin/registration-form').then((r) => { setDraft(r.data.data.draft); setPublished(r.data.data.published); }, (e) => setNotice({ tone: 'error', text: errorMessage(e) }));
  }, []);
  if (!draft) return notice ? <Alert>{notice.text}</Alert> : <Spinner />;

  const set = (patch: Partial<RegistrationFormConfig>) => { setNotice(null); setDraft({ ...draft, ...patch }); };
  const field = (i: number, patch: Partial<RegistrationFormConfig['fields'][number]>) => set({ fields: draft.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const move = (i: number, by: number) => {
    const fields = [...draft.fields];
    const [f] = fields.splice(i, 1);
    fields.splice(i + by, 0, f);
    set({ fields });
  };
  const body = (d: RegistrationFormConfig) => ({ title: d.title, description: d.description, freeButton: d.freeButton, paidButton: d.paidButton, profileTitle: d.profileTitle, profileDescription: d.profileDescription, fields: d.fields.map(({ key, mode, profile }) => ({ key, mode, profile })) });
  const strip = (d: RegistrationFormConfig | null) => (d ? JSON.stringify(body(d)) : '');
  const changed = strip(draft) !== strip(published);

  async function save(publish: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      const d = (await api.put(`/admin/registration-form${publish ? '?publish=true' : ''}`, body(draft!))).data.data;
      setDraft(d.draft);
      setPublished(d.published);
      setNotice({ tone: 'success', text: publish ? 'Published. The sign-up form changes straight away.' : 'Draft saved. Visitors still see the published form.' });
    } catch (e) { setNotice({ tone: 'error', text: errorMessage(e) }); } finally { setBusy(false); }
  }
  const list = passes.data?.passes ?? [];

  return (
    <div>
      <PageHead title="Registration Form Settings" />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="glass space-y-4 p-5">
            <h2 className="text-lg font-semibold">Headings and buttons</h2>
            <Field label="Form heading"><input className="input" maxLength={80} value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <Field label="Form description"><textarea className="input" rows={2} maxLength={300} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Free pass button"><input className="input" maxLength={40} value={draft.freeButton} onChange={(e) => set({ freeButton: e.target.value })} /></Field>
              <Field label="Paid pass button"><input className="input" maxLength={40} value={draft.paidButton} onChange={(e) => set({ paidButton: e.target.value })} /></Field>
            </div>
            <Field label="“Complete your profile” heading"><input className="input" maxLength={80} value={draft.profileTitle} onChange={(e) => set({ profileTitle: e.target.value })} /></Field>
            <Field label="“Complete your profile” description"><textarea className="input" rows={2} maxLength={300} value={draft.profileDescription} onChange={(e) => set({ profileDescription: e.target.value })} /></Field>
          </div>

          <div className="glass p-5">
            <h2 className="text-lg font-semibold">Additional fields</h2>
            <p className="mb-3 text-sm text-soft">Required and Optional fields appear on the sign-up form, in this order. Hidden fields are not asked at sign-up. “Show in profile” controls whether the field appears under Complete your profile in the dashboard; switch both off to disable a field entirely.</p>
            <ol className="space-y-2">
              {draft.fields.map((f, i) => (
                <li key={f.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-line/70 bg-slate2 px-3 py-2">
                  <span className="flex gap-1">
                    <button type="button" className="btn-sm !min-h-[32px] !px-2" disabled={i === 0} aria-label={`Move ${f.label} up`} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className="btn-sm !min-h-[32px] !px-2" disabled={i === draft.fields.length - 1} aria-label={`Move ${f.label} down`} onClick={() => move(i, 1)}>↓</button>
                  </span>
                  <span className="min-w-[9rem] flex-1 text-sm font-medium">{f.label}</span>
                  <select aria-label={`${f.label} at sign-up`} className="input !min-h-[38px] !w-auto" value={f.mode} onChange={(e) => field(i, { mode: e.target.value as FieldMode })}>
                    {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-[#2057A6]" checked={f.profile} onChange={(e) => field(i, { profile: e.target.checked })} />Show in profile</label>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-soft">Always asked (cannot be changed)</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-soft">{FIXED.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="mt-3 rounded-lg bg-ice/[0.04] p-3 text-xs text-soft">A mobile number is always needed to continue to payment on a paid pass, because the payment provider requires it. It stays optional for free passes unless you set it to Required.</p>
          </div>

          <div className="glass p-5">
            <h2 className="text-lg font-semibold">Booking availability and pricing</h2>
            <p className="mb-3 text-sm text-soft">Prices, offers and whether a pass is open are set in Ticket Management. The form always shows the live price.</p>
            {passes.loading && !passes.data ? <Spinner /> : (
              <ul className="space-y-2">
                {list.map((p) => <li key={p._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-slate2 px-3 py-2 text-sm"><b>{p.name}</b><span>{p.price ? rupees(p.price) : 'Free'} · <span className="text-soft">{STATUS_TEXT[p.status]}</span></span></li>)}
                {!list.length && <li className="text-sm text-soft">No public passes are on sale.</li>}
              </ul>
            )}
            <Link to="/admin/dashboard/tickets" className="btn-ghost mt-4">Open Ticket Management</Link>
          </div>

          <div className="space-y-3">
            {changed && <p className="text-xs font-semibold text-amber-700">You have changes that are not published yet.</p>}
            {notice && <Alert tone={notice.tone === 'success' ? 'success' : undefined}>{notice.text}</Alert>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => save(true)}>Publish</button>
              <a className="btn-sm" href={`${BASE}/register`} target="_blank" rel="noopener noreferrer">View live form ↗</a>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <p className="label">Preview (draft)</p>
          <div className="rounded-2xl border border-line bg-navy p-4 sm:p-6">
            {passes.data ? (
              <RegistrationCard preview config={draft} passes={list} paymentsOpen={Boolean(passes.data.paymentsOpen)} ticketId={ticketId} onTicket={setTicketId} />
            ) : <Spinner />}
          </div>
          <p className="mt-2 text-xs text-soft">This is how the sign-up card looks with your draft settings. Nothing is sent from the preview.</p>
        </div>
      </div>
    </div>
  );
}
