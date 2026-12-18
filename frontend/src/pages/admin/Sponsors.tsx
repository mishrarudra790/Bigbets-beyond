import { FormEvent, useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Async, Field, Modal } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';
import { fromZoneInput, toZoneInput } from '../../utils/format';
import { AdminSponsor, IST, MediaPicker, PlacementMeta, StateBadge } from './adShared';

interface Category { key: string; name: string; custom: boolean }
const PAYMENT = [['pending', 'Payment pending'], ['paid', 'Paid (verified)'], ['complimentary', 'Complimentary (organisers\' own)'], ['refunded', 'Refunded']] as const;
const body = (s: Partial<AdminSponsor>) => ({
  name: s.name, company: s.company ?? '', logo: s.logo ?? '', website: s.website ?? '', contactEmail: s.contactEmail ?? '', tier: s.tier ?? 'community-partner',
  order: Number(s.order) || 0, active: s.active !== false, startsAt: s.startsAt || '', endsAt: s.endsAt || '', paymentStatus: s.paymentStatus ?? 'pending',
  paymentAmount: Number(s.paymentAmount) || 0, paymentRef: s.paymentRef ?? '', registrationRef: s.registrationRef ?? '', placements: s.placements ?? [], notes: s.notes ?? '',
});
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString([], { dateStyle: 'medium', timeZone: IST }) : '—');

function SponsorForm({ sponsor, categories, placements, onClose, onSaved }: { sponsor: Partial<AdminSponsor>; categories: Category[]; placements: PlacementMeta[]; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Partial<AdminSponsor>>({ active: true, tier: 'community-partner', paymentStatus: 'pending', placements: [], order: 0, ...sponsor });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<AdminSponsor>) => setV((x) => ({ ...x, ...p }));
  const toggle = (k: string) => set({ placements: v.placements?.includes(k) ? v.placements.filter((x) => x !== k) : [...(v.placements ?? []), k] });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (sponsor._id) await api.put(`/admin/sponsors/${sponsor._id}`, body(v)); else await api.post('/admin/sponsors', body(v));
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <Modal title={sponsor._id ? 'Edit sponsor' : 'Add sponsor'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Company name"><input className="input" required maxLength={100} value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Company description"><textarea className="input" rows={3} maxLength={500} value={v.company ?? ''} onChange={(e) => set({ company: e.target.value })} /></Field>
        <MediaPicker kind="image" label="Company logo" hint="JPG, PNG, WebP or GIF up to 5 MB. Shown in its own colours. A transparent PNG works best." value={v.logo ?? ''} onChange={(logo) => set({ logo })} />
        <Field label="Website" hint="The default destination for the sponsor's ads. Must start with https://"><input className="input" type="url" placeholder="https://" value={v.website ?? ''} onChange={(e) => set({ website: e.target.value.trim() })} /></Field>
        <Field label="Contact email"><input className="input" type="email" value={v.contactEmail ?? ''} onChange={(e) => set({ contactEmail: e.target.value })} /></Field>
        <Field label="Sponsorship category">
          <select className="input" value={v.tier} onChange={(e) => set({ tier: e.target.value })}>{categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Sponsorship starts (IST)" hint="Empty = now"><input className="input" type="datetime-local" value={toZoneInput(v.startsAt ?? undefined, IST)} onChange={(e) => set({ startsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
          <Field label="Sponsorship ends (IST)" hint="Empty = no end"><input className="input" type="datetime-local" value={toZoneInput(v.endsAt ?? undefined, IST)} onChange={(e) => set({ endsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
        </div>
        <fieldset className="space-y-3 rounded-xl border border-line/70 p-3">
          <legend className="px-1 text-sm font-semibold">Payment</legend>
          <Field label="Payment status" hint="Advertising starts only when this is Paid or Complimentary, or when the linked Sponsorship Pass booking is paid.">
            <select className="input" value={v.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value as AdminSponsor['paymentStatus'] })}>{PAYMENT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount received (₹)"><input className="input" type="number" min={0} value={v.paymentAmount ?? 0} onChange={(e) => set({ paymentAmount: Number(e.target.value) })} /></Field>
            <Field label="Payment reference"><input className="input" maxLength={100} value={v.paymentRef ?? ''} onChange={(e) => set({ paymentRef: e.target.value })} /></Field>
          </div>
          <Field label="Sponsorship Pass booking ID (optional)" hint="The booking ID of the sponsor's ₹49,999 Sponsorship Pass. When that booking is approved and paid, payment counts as verified automatically."><input className="input" maxLength={40} value={v.registrationRef ?? ''} onChange={(e) => set({ registrationRef: e.target.value.trim() })} /></Field>
        </fieldset>
        <fieldset className="rounded-xl border border-line/70 p-3">
          <legend className="px-1 text-sm font-semibold">Advertisement placements</legend>
          <p className="mb-2 text-xs text-soft">Tick the placements this sponsor may advertise in. None ticked means any placement.</p>
          <div className="grid max-h-44 gap-1 overflow-y-auto sm:grid-cols-2">
            {placements.map((p) => <label key={p.key} className="flex items-start gap-2 py-1 text-sm"><input type="checkbox" className="mt-0.5 accent-[#2057A6]" checked={v.placements?.includes(p.key)} onChange={() => toggle(p.key)} />{p.label}</label>)}
          </div>
        </fieldset>
        <Field label="Internal notes"><textarea className="input" rows={2} maxLength={1000} value={v.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <Field label="Display order"><input className="input" type="number" min={0} value={v.order ?? 0} onChange={(e) => set({ order: Number(e.target.value) })} /></Field>
        <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={v.active !== false} onChange={(e) => set({ active: e.target.checked })} />Visible (switching a sponsor off hides all of its ads)</label>
        {error && <Alert>{error}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save sponsor'}</button>
      </form>
    </Modal>
  );
}

/** Sponsorship Management: sponsor profiles, categories, payment and the periods they may advertise in. */
export default function SponsorsAdmin() {
  const sponsors = useFetch<AdminSponsor[]>('/admin/sponsors');
  const cats = useFetch<Category[]>('/admin/sponsor-categories');
  const meta = useFetch<PlacementMeta[]>('/admin/ads/meta');
  const [editing, setEditing] = useState<Partial<AdminSponsor> | null>(null);
  const [newCat, setNewCat] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (task: () => Promise<unknown>, done = '') => { setError(''); setNotice(''); try { await task(); await Promise.all([sponsors.reload(), cats.reload()]); if (done) setNotice(done); } catch (e) { setError(errorMessage(e)); } };

  return (
    <div>
      <PageHead title="Sponsorship Management"><button type="button" className="btn-primary" onClick={() => setEditing({})}>Add sponsor</button></PageHead>
      <p className="mb-5 max-w-3xl text-sm text-soft">Each sponsor's advertisements go live only while the sponsor is visible, inside the sponsorship dates, and <b>paid</b> (or complimentary). Promotional material is approved separately, per advertisement.</p>
      {notice && <div className="mb-3"><Alert tone="success">{notice}</Alert></div>}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <Async loading={(sponsors.loading && !sponsors.data) || (cats.loading && !cats.data)} error={sponsors.error || cats.error} retry={() => { sponsors.reload(); cats.reload(); }}>
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{['Sponsor', 'Category', 'Payment', 'Period (IST)', 'Ads', 'Status', 'Actions'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {!sponsors.data?.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-soft">No sponsors yet. Add the first one.</td></tr>}
              {sponsors.data?.map((s) => (
                <tr key={s._id} className="border-b border-line/40 align-top">
                  <td className="px-4 py-3"><div className="flex items-center gap-3">{s.logo ? <img src={assetUrl(s.logo)} alt="" className="h-10 w-16 shrink-0 object-contain" /> : <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-ice/[0.05] text-[10px] text-soft">No logo</span>}<div className="min-w-0"><b>{s.name}</b>{s.website && <p className="break-all text-xs text-soft">{s.website}</p>}</div></div></td>
                  <td className="px-4 py-3">{s.categoryName}</td>
                  <td className="px-4 py-3 capitalize">{s.paymentStatus}{s.paymentAmount > 0 && <p className="text-xs text-soft">₹{s.paymentAmount.toLocaleString('en-IN')}{s.paymentRef ? ` · ${s.paymentRef}` : ''}</p>}{s.registrationRef && <p className="text-xs text-soft">Pass {s.registrationRef}</p>}</td>
                  <td className="px-4 py-3 text-xs">{day(s.startsAt)} → {s.endsAt ? day(s.endsAt) : 'open'}</td>
                  <td className="px-4 py-3">{s.adCount}{s.placements.length > 0 && <p className="text-xs text-soft">{s.placements.length} placement{s.placements.length > 1 ? 's' : ''}</p>}</td>
                  <td className="px-4 py-3"><StateBadge state={s.status ?? 'ok'} /></td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="btn-sm" onClick={() => setEditing(s)}>Edit</button>
                      {s.paymentStatus === 'pending' && <button type="button" className="btn-sm" onClick={() => window.confirm(`Mark ${s.name}'s payment as received and verified?`) && run(() => api.put(`/admin/sponsors/${s._id}`, body({ ...s, paymentStatus: 'paid' })), 'Payment marked as verified.')}>Mark paid</button>}
                      <button type="button" className="btn-sm" onClick={() => run(() => api.put(`/admin/sponsors/${s._id}`, body({ ...s, active: !s.active })))}>{s.active ? 'Switch off' : 'Switch on'}</button>
                      <button type="button" className="btn-sm" onClick={() => window.confirm(`Delete ${s.name}? This cannot be undone.`) && run(() => api.delete(`/admin/sponsors/${s._id}`), 'Deleted.')}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="glass mt-6 p-5">
          <h2 className="text-lg font-semibold">Sponsorship categories</h2>
          <p className="mb-3 text-sm text-soft">The eight standard categories are always available. Add your own below.</p>
          <ul className="mb-4 flex flex-wrap gap-2">
            {cats.data?.map((c) => (
              <li key={c.key} className="flex items-center gap-2 rounded-full border border-line/70 bg-slate2 py-1 pl-3 pr-2 text-sm">
                {c.name}
                {c.custom && <button type="button" aria-label={`Remove ${c.name}`} className="flex h-6 w-6 items-center justify-center rounded-full text-soft hover:bg-ice/[0.07] hover:text-ice" onClick={() => window.confirm(`Remove the category “${c.name}”?`) && run(() => api.delete(`/admin/sponsor-categories/${c.key}`), 'Category removed.')}>×</button>}
              </li>
            ))}
          </ul>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (newCat.trim().length > 1) run(async () => { await api.post('/admin/sponsor-categories', { name: newCat.trim() }); setNewCat(''); }, 'Category added.'); }}>
            <input className="input !w-64" placeholder="New category, e.g. Education Partner" maxLength={60} value={newCat} onChange={(e) => setNewCat(e.target.value)} aria-label="New sponsorship category" />
            <button className="btn-ghost">Add category</button>
          </form>
        </div>
      </Async>
      {editing && <SponsorForm sponsor={editing} categories={cats.data ?? []} placements={meta.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); sponsors.reload(); setNotice('Saved.'); }} />}
    </div>
  );
}
