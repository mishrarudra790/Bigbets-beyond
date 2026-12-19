import { FormEvent, useState } from 'react';
import { Preview } from '../../pages/admin/Ads';
import { AdminAd, AdminSponsor, IST, MediaPicker, PlacementMeta, STATE_HELP, StateBadge, adBody, sponsorBody } from '../../pages/admin/adShared';
import { api, assetUrl, errorMessage } from '../../services/api';
import { fromZoneInput, toZoneInput } from '../../utils/format';
import { Alert, Field, Modal } from '../ui';

interface Category { key: string; name: string }
type RoomOption = { _id: string; name: string };
interface Props {
  placement: PlacementMeta;
  ads: AdminAd[];
  sponsors: AdminSponsor[];
  categories: Category[];
  rooms: RoomOption[];
  onClose: () => void;
  onChanged: () => void;
}

const PAYMENT: [AdminSponsor['paymentStatus'], string][] = [['pending', 'Payment pending'], ['paid', 'Paid (verified)'], ['complimentary', "Complimentary (organisers' own)"]];

/** Sponsor details, filled in right where the sponsor is chosen. */
function SponsorQuick({ initial, categories, onSaved, onCancel }: { initial?: AdminSponsor; categories: Category[]; onSaved: (s: AdminSponsor) => void; onCancel?: () => void }) {
  const [v, setV] = useState<Partial<AdminSponsor>>({ tier: 'community-partner', paymentStatus: 'pending', active: true, ...initial });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<AdminSponsor>) => setV((x) => ({ ...x, ...p }));
  async function save(e?: { preventDefault(): void; stopPropagation(): void }) {
    e?.preventDefault();
    e?.stopPropagation();
    setBusy(true);
    setError('');
    try {
      const body = sponsorBody(v);
      const r = initial ? await api.put(`/admin/sponsors/${initial._id}`, body) : await api.post('/admin/sponsors', body);
      onSaved(r.data.data);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    // Enter inside this box saves the sponsor; it must not submit the advertisement form around it.
    <div className="space-y-3 rounded-xl border border-electric/30 bg-electric/[0.04] p-3" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); if (v.name) save(e); } }}>
      <p className="text-sm font-semibold">{initial ? 'Sponsor details' : 'New sponsor'}</p>
      <Field label="Company name"><input className="input" required maxLength={100} value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
      <MediaPicker kind="image" label="Company logo" hint="Shown in its own colours. A transparent PNG works best." value={v.logo ?? ''} onChange={(logo) => set({ logo })} />
      <Field label="Website" hint="Where the logo or ad links to if no other link is set."><input className="input" type="url" placeholder="https://" value={v.website ?? ''} onChange={(e) => set({ website: e.target.value.trim() })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Sponsorship category"><select className="input" value={v.tier} onChange={(e) => set({ tier: e.target.value })}>{categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select></Field>
        <Field label="Payment"><select className="input" value={v.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value as AdminSponsor['paymentStatus'] })}>{PAYMENT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      <p className="text-xs text-soft">Ads go live only when the sponsor is Paid or Complimentary.</p>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <button type="button" className="btn-primary" disabled={busy || !v.name} onClick={() => save()}>{busy ? 'Saving…' : initial ? 'Save sponsor' : 'Add sponsor'}</button>
        {onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

/** One short form: who the sponsor is, what the ad says, and when it goes live. */
function AdFormSimple({ placement, ad, sponsors, categories, rooms, onDone, onCancel }: { placement: PlacementMeta; ad?: AdminAd; sponsors: AdminSponsor[]; categories: Category[]; rooms: RoomOption[]; onDone: (saved: AdminAd) => void; onCancel: () => void }) {
  const kind = placement.kind;
  const logos = kind === 'logos';
  const badge = kind === 'badge';
  const ticker = kind === 'ticker';
  const creative = kind === 'vertical' || kind === 'banner' || kind === 'inline';
  const [v, setV] = useState<Partial<AdminAd>>({ priority: 0, order: 0, active: true, approval: 'approved', autoplay: true, muted: true, durationSec: 0, publishMode: 'auto', ...ad });
  const [list, setList] = useState(sponsors);
  const [sponsorMode, setSponsorMode] = useState<'pick' | 'new' | 'edit'>(sponsors.length || ad ? 'pick' : 'new');
  const [schedule, setSchedule] = useState(Boolean(ad?.startsAt || ad?.endsAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<AdminAd>) => setV((x) => ({ ...x, ...p }));
  const sponsor = list.find((s) => s._id === v.sponsorId);

  async function submit(mode: 'live' | 'draft' | 'keep') {
    setError('');
    if (!v.sponsorId) return setError('Choose a sponsor first, or add a new one.');
    if (ticker && !v.title?.trim()) return setError('Write the message to show in the ticker.');
    if (creative && !(v.image || v.video || v.title?.trim())) return setError('Add a banner or video, or at least a headline.');
    setBusy(true);
    try {
      const format = ticker ? 'ticker' : v.video ? 'video' : v.image ? 'image' : 'card';
      const body = adBody({ ...v, placement: placement.key, format, approval: 'approved', publishMode: mode === 'live' ? 'auto' : mode === 'draft' ? 'manual' : v.publishMode, startsAt: schedule ? v.startsAt : null, endsAt: schedule ? v.endsAt : null });
      const r = ad ? await api.put(`/admin/ads/${ad._id}`, body) : await api.post('/admin/ads', body);
      onDone(r.data.data);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  async function markPaid() {
    if (!sponsor) return;
    try {
      const r = await api.put(`/admin/sponsors/${sponsor._id}`, sponsorBody({ ...sponsor, paymentStatus: 'paid' }));
      setList((l) => l.map((s) => (s._id === sponsor._id ? { ...s, ...r.data.data } : s)));
    } catch (err) { setError(errorMessage(err)); }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(ad ? 'keep' : 'live'); }} className="space-y-5">
      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wider text-electric">1 · Sponsor</h3>
        {sponsorMode === 'new' ? (
          <SponsorQuick categories={categories} onCancel={list.length ? () => setSponsorMode('pick') : undefined}
            onSaved={(s) => { setList((l) => [...l, { ...s, adCount: 0 }]); set({ sponsorId: s._id }); setSponsorMode('pick'); }} />
        ) : sponsorMode === 'edit' && sponsor ? (
          <SponsorQuick initial={sponsor} categories={categories} onCancel={() => setSponsorMode('pick')} onSaved={(s) => { setList((l) => l.map((x) => (x._id === s._id ? { ...x, ...s } : x))); setSponsorMode('pick'); }} />
        ) : (
          <>
            <div className="flex gap-2">
              <select className="input" aria-label="Sponsor" value={v.sponsorId ?? ''} onChange={(e) => set({ sponsorId: e.target.value })}>
                <option value="">Choose a sponsor…</option>
                {list.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
              <button type="button" className="btn-ghost shrink-0" onClick={() => setSponsorMode('new')}>＋ New</button>
            </div>
            {sponsor && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line/70 bg-navy/40 p-3 text-sm">
                {sponsor.logo ? <img src={assetUrl(sponsor.logo)} alt="" className="h-10 w-16 object-contain" /> : <span className="text-xs text-amber-700">No logo yet</span>}
                <div className="min-w-0 flex-1"><b>{sponsor.name}</b><p className="text-xs capitalize text-soft">{sponsor.categoryName ?? sponsor.tier} · {sponsor.paymentStatus}</p></div>
                {sponsor.paymentStatus === 'pending' && <button type="button" className="btn-sm" onClick={markPaid}>Mark paid</button>}
                <button type="button" className="btn-sm" onClick={() => setSponsorMode('edit')}>Edit sponsor</button>
              </div>
            )}
            {sponsor && sponsor.paymentStatus !== 'paid' && sponsor.paymentStatus !== 'complimentary' && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">This sponsor has not paid yet, so the ad will wait until you mark it paid.</p>}
            {logos && sponsor && !sponsor.logo && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">This area shows the sponsor's logo. Add one with “Edit sponsor”.</p>}
          </>
        )}
      </section>

      {!logos && (
        <section className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-electric">2 · {ticker ? 'Message' : 'Advertisement'}</h3>
          {placement.key === 'small-room' && (
            <Field label="Show on" hint="One room, or every small room."><select className="input" value={v.roomId ?? ''} onChange={(e) => set({ roomId: e.target.value || null })}><option value="">All rooms</option>{rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}</select></Field>
          )}
          {creative && (
            <>
              <MediaPicker kind="image" label="Banner image or GIF" hint={`JPG, PNG, WebP or GIF up to 5 MB. Recommended ${placement.size}.`} value={v.image ?? ''} onChange={(image) => set({ image })} />
              <MediaPicker kind="video" label="Promotional video (optional)" hint="MP4 or WebM up to about 4 MB, or paste a link to a YouTube or Vimeo video. Plays muted." value={v.video ?? ''} onChange={(video) => set({ video })} />
            </>
          )}
          <Field label={ticker ? 'Message shown in the ticker' : badge ? 'Label (optional)' : 'Headline'} hint={badge ? 'Replaces the “Powered by” wording.' : creative ? 'Leave empty if your image already contains its own text.' : undefined}>
            <input className="input" maxLength={150} value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          {creative && <Field label="Short description (optional)"><textarea className="input" rows={2} maxLength={400} value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>}
          {creative && <Field label="Button text (optional)"><input className="input" maxLength={30} placeholder="Learn More" value={v.buttonText ?? ''} onChange={(e) => set({ buttonText: e.target.value })} /></Field>}
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wider text-electric">{logos ? '2' : '3'} · Link</h3>
        <Field label="Where it goes when clicked" hint="Opens in a new tab. Must start with https://. Empty uses the sponsor's website."><input className="input" type="url" placeholder="https://" value={v.linkUrl ?? ''} onChange={(e) => set({ linkUrl: e.target.value.trim() })} /></Field>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wider text-electric">{logos ? '3' : '4'} · When</h3>
        <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} />Choose start and end dates (otherwise it runs until I stop it)</label>
        {schedule && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts (IST)"><input className="input" type="datetime-local" value={toZoneInput(v.startsAt ?? undefined, IST)} onChange={(e) => set({ startsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
            <Field label="Ends (IST)" hint="Removed automatically after this."><input className="input" type="datetime-local" value={toZoneInput(v.endsAt ?? undefined, IST)} onChange={(e) => set({ endsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
          </div>
        )}
        <details className="rounded-xl border border-line/70 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">More options</summary>
          <div className="mt-3 space-y-3">
            <Field label="Name (only you see it)"><input className="input" maxLength={120} value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
            {creative && <MediaPicker kind="image" label="Separate mobile banner" hint="Shown on phones instead of the main banner." value={v.mobileImage ?? ''} onChange={(mobileImage) => set({ mobileImage })} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Priority (0–100)" hint="Higher shows first"><input className="input" type="number" min={0} max={100} value={v.priority ?? 0} onChange={(e) => set({ priority: Number(e.target.value) })} /></Field>
              {!logos && !ticker && <Field label="Show for (seconds)" hint="0 = the area's usual speed"><input className="input" type="number" min={0} max={120} value={v.durationSec ?? 0} onChange={(e) => set({ durationSec: Number(e.target.value) })} /></Field>}
            </div>
            {creative && v.video && (
              <div className="flex flex-wrap gap-5">
                <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#2057A6]" checked={v.autoplay !== false} onChange={(e) => set({ autoplay: e.target.checked })} />Play automatically</label>
                <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#2057A6]" checked={v.muted !== false} onChange={(e) => set({ muted: e.target.checked })} />Muted (recommended)</label>
              </div>
            )}
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#2057A6]" checked={v.active !== false} onChange={(e) => set({ active: e.target.checked })} />Switched on</label>
          </div>
        </details>
      </section>

      {error && <Alert>{error}</Alert>}
      <div className="sticky bottom-0 -mx-1 flex flex-wrap gap-2 border-t border-line/60 bg-slate2 px-1 pb-1 pt-3">
        {ad ? <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button> : (
          <>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save & go live'}</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => submit('draft')}>Save as draft</button>
          </>
        )}
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** What opens when you click an area of the layout: its ads, and a short form to add or change one. */
export default function ZonePanel({ placement, ads, sponsors, categories, rooms, onClose, onChanged }: Props) {
  const [form, setForm] = useState<{ ad?: AdminAd } | null>(null);
  const [preview, setPreview] = useState<AdminAd | null>(null);
  const [rotation, setRotation] = useState(placement.rotationSec);
  const [enabled, setEnabled] = useState(placement.enabled);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (task: () => Promise<unknown>, done = '') => {
    setError(''); setNotice('');
    try { await task(); onChanged(); if (done) setNotice(done); } catch (e) { setError(errorMessage(e)); }
  };
  const act = (a: AdminAd, action: 'publish' | 'pause' | 'resume' | 'approve') => run(() => api.post(`/admin/ads/${a._id}/action`, { action }), action === 'pause' ? 'Paused.' : action === 'approve' ? 'Approved.' : 'Published. It shows on the website within a minute.');
  const markPaid = (a: AdminAd) => {
    const s = sponsors.find((x) => x._id === a.sponsorId);
    if (s) run(() => api.put(`/admin/sponsors/${s._id}`, sponsorBody({ ...s, paymentStatus: 'paid' })), 'Payment marked as received. The ad goes live now.');
  };

  return (
    <>
    <Modal title={placement.label} onClose={onClose}>
      {form ? (
        <AdFormSimple placement={placement} ad={form.ad} sponsors={sponsors} categories={categories} rooms={rooms} onCancel={() => setForm(null)}
          onDone={(saved) => { setForm(null); onChanged(); setNotice(`Saved. ${STATE_HELP[saved.state] ?? ''}`); }} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-soft">Size: {placement.size}</p>
          {notice && <Alert tone="success">{notice}</Alert>}
          {error && <Alert>{error}</Alert>}

          {!ads.length ? <p className="rounded-xl border border-dashed border-electric/40 bg-electric/[0.04] p-5 text-center text-sm text-soft">Nothing here yet, so this area is hidden on the website.</p> : (
            <ul className="space-y-2">
              {ads.map((a) => (
                <li key={a._id} className="rounded-xl border border-line/70 bg-slate2 p-3">
                  <div className="flex items-center gap-3">
                    {a.image ? <img src={assetUrl(a.image)} alt="" className="h-12 w-20 shrink-0 rounded-lg border border-line/60 object-cover" /> : a.sponsor?.logo ? <img src={assetUrl(a.sponsor.logo)} alt="" className="h-12 w-20 shrink-0 object-contain" /> : <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-ice/[0.05] text-[10px] text-soft">{a.video ? 'Video' : 'Text'}</span>}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a.name || a.title || a.sponsor?.name} <StateBadge state={a.state} /></p>
                      <p className="text-xs text-soft">{STATE_HELP[a.state]}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {a.state === 'awaiting-payment' && <button type="button" className="btn-sm" onClick={() => markPaid(a)}>Mark sponsor paid</button>}
                    {a.approval === 'pending' && <button type="button" className="btn-sm" onClick={() => act(a, 'approve')}>Approve</button>}
                    <button type="button" className="btn-sm" onClick={() => setForm({ ad: a })}>Edit</button>
                    <button type="button" className="btn-sm" onClick={() => setPreview(a)}>Preview</button>
                    {a.status === 'published'
                      ? <button type="button" className="btn-sm" onClick={() => act(a, 'pause')}>Pause</button>
                      : <button type="button" className="btn-sm" onClick={() => act(a, a.status === 'paused' ? 'resume' : 'publish')}>{a.status === 'paused' ? 'Resume' : 'Publish'}</button>}
                    <button type="button" className="btn-sm" onClick={() => run(() => api.post(`/admin/ads/${a._id}/duplicate`), 'Duplicated as a draft.')}>Duplicate</button>
                    <button type="button" className="btn-sm" onClick={() => window.confirm('Delete this advertisement and its statistics? This cannot be undone.') && run(() => api.delete(`/admin/ads/${a._id}`), 'Deleted.')}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <button type="button" className="btn-primary w-full" onClick={() => setForm({})}>＋ {placement.kind === 'logos' ? 'Add a sponsor logo' : 'Add advertisement here'}</button>

          <details className="rounded-xl border border-line/70 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Area settings</summary>
            <div className="mt-3 flex flex-wrap items-end gap-4">
              {placement.kind !== 'ticker' && <Field label="Switch ads every (seconds)"><input className="input !w-32" type="number" min={1} max={120} value={rotation} onChange={(e) => setRotation(Number(e.target.value))} /></Field>}
              <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Show this area on the website</label>
              <button type="button" className="btn-ghost" onClick={() => run(() => api.put(`/admin/ads/placements/${placement.key}`, { rotationSec: rotation || placement.defaultRotationSec, enabled }), 'Area settings saved.')}>Save</button>
            </div>
          </details>
        </div>
      )}
    </Modal>
    {preview && <Preview ad={preview} placement={placement} onClose={() => setPreview(null)} />}
    </>
  );
}
