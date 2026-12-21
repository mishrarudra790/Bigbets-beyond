import { useState } from 'react';
import { AdminAd, IST, MediaPicker, PlacementMeta, StateBadge, adBody, toPublicAd } from '../../pages/admin/adShared';
import { api, assetUrl, errorMessage } from '../../services/api';
import { fromZoneInput, toZoneInput } from '../../utils/format';
import { AdRenderer } from '../ads/AdView';
import { Alert, Field, Modal } from '../ui';

type RoomOption = { _id: string; name: string };
interface Props {
  placement: PlacementMeta;
  ads: AdminAd[];
  rooms: RoomOption[];
  onClose: () => void;
  onChanged: () => void;
}

const HELP: Record<string, string> = {
  live: 'It is live on the website now.',
  scheduled: 'It will go live automatically at its start time.',
  draft: 'It is saved as a draft. Press Publish to put it on the website.',
  paused: 'It is paused. Press Resume to show it again.',
  expired: 'Its end time has passed, so it was removed from the website.',
  inactive: 'It is switched off.',
};

/** One short form: the picture or text, where it links, and save. Saving puts it on the website. */
function AdForm({ placement, ad, rooms, onDone, onCancel }: { placement: PlacementMeta; ad?: AdminAd; rooms: RoomOption[]; onDone: (saved: AdminAd) => void; onCancel: () => void }) {
  const kind = placement.kind;
  const logos = kind === 'logos';
  const badge = kind === 'badge';
  const ticker = kind === 'ticker';
  const creative = kind === 'vertical' || kind === 'banner' || kind === 'inline';
  const [v, setV] = useState<Partial<AdminAd>>({ priority: 0, order: 0, active: true, autoplay: true, muted: true, durationSec: 0, publishMode: 'auto', ...ad });
  const [schedule, setSchedule] = useState(Boolean(ad?.startsAt || ad?.endsAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<AdminAd>) => setV((x) => ({ ...x, ...p }));

  async function save(live: boolean) {
    setError('');
    if (ticker && !v.title?.trim()) return setError('Write the message to show in the ticker.');
    if (creative && !(v.image || v.video || v.title?.trim())) return setError('Upload a banner or video, or write a headline.');
    if (logos && !v.image && !ad?.sponsor?.logo) return setError('Upload a logo.');
    setBusy(true);
    try {
      const format = ticker ? 'ticker' : v.video ? 'video' : v.image ? 'image' : 'card';
      const body = adBody({ ...v, placement: placement.key, format, publishMode: live ? 'auto' : 'manual', startsAt: schedule ? v.startsAt : null, endsAt: schedule ? v.endsAt : null });
      let saved: AdminAd = (ad ? await api.put(`/admin/ads/${ad._id}`, body) : await api.post('/admin/ads', body)).data.data;
      // Saving means "show it": an ad that was paused is switched back on as well.
      if (live && saved.status !== 'published') saved = (await api.post(`/admin/ads/${saved._id}/action`, { action: 'publish' })).data.data;
      onDone(saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(true); }} className="space-y-4">
      {placement.key === 'small-room' && (
        <Field label="Show on"><select className="input" value={v.roomId ?? ''} onChange={(e) => set({ roomId: e.target.value || null })}><option value="">All rooms</option>{rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}</select></Field>
      )}
      {creative && (
        <>
          <MediaPicker kind="image" label="Banner image or GIF" hint={`Recommended ${placement.size}. Large photos are made smaller automatically.`} value={v.image ?? ''} onChange={(image) => set({ image })} />
          <MediaPicker kind="video" label="Video (optional)" hint="MP4 or WebM up to 4 MB, or paste a YouTube or Vimeo link. Plays muted." value={v.video ?? ''} onChange={(video) => set({ video })} />
        </>
      )}
      {(logos || badge) && (
        <>
          <MediaPicker kind="image" label="Logo" hint="Shown in its own colours. A transparent PNG works best." value={v.image ?? ''} onChange={(image) => set({ image })} />
          <Field label="Company name"><input className="input" maxLength={120} value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
        </>
      )}
      {!logos && (
        <Field label={ticker ? 'Message shown in the ticker' : badge ? 'Label (optional)' : 'Headline (optional)'} hint={badge ? 'Replaces the “Powered by” wording.' : creative ? 'Leave empty if your image already contains its own text.' : undefined}>
          <input className="input" maxLength={150} value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
        </Field>
      )}
      {creative && <Field label="Button text (optional)"><input className="input" maxLength={30} placeholder="Learn More" value={v.buttonText ?? ''} onChange={(e) => set({ buttonText: e.target.value })} /></Field>}
      <Field label="Link when clicked (optional)" hint="Opens in a new tab. Must start with https://"><input className="input" type="url" placeholder="https://" value={v.linkUrl ?? ''} onChange={(e) => set({ linkUrl: e.target.value.trim() })} /></Field>

      <details className="rounded-xl border border-line/70 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">More options</summary>
        <div className="mt-3 space-y-3">
          {creative && <Field label="Short description"><textarea className="input" rows={2} maxLength={400} value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>}
          {creative && <MediaPicker kind="image" label="Separate mobile banner" hint="Shown on phones instead of the main banner." value={v.mobileImage ?? ''} onChange={(mobileImage) => set({ mobileImage })} />}
          <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} />Choose start and end dates</label>
          {schedule && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Starts (IST)"><input className="input" type="datetime-local" value={toZoneInput(v.startsAt ?? undefined, IST)} onChange={(e) => set({ startsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
              <Field label="Ends (IST)"><input className="input" type="datetime-local" value={toZoneInput(v.endsAt ?? undefined, IST)} onChange={(e) => set({ endsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
            </div>
          )}
          <Field label="Order" hint="Lower numbers show first"><input className="input !w-28" type="number" min={0} value={v.order ?? 0} onChange={(e) => set({ order: Number(e.target.value) })} /></Field>
        </div>
      </details>

      {error && <Alert>{error}</Alert>}
      <div className="sticky bottom-0 -mx-1 flex flex-wrap gap-2 border-t border-line/60 bg-slate2 px-1 pb-1 pt-3">
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save & go live'}</button>
        {!ad && <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save as draft</button>}
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** What opens when you click an area of the layout: its ads, and a short form to add or change one. */
export default function ZonePanel({ placement, ads, rooms, onClose, onChanged }: Props) {
  // An empty area opens straight on the form.
  const [form, setForm] = useState<{ ad?: AdminAd } | null>(ads.length ? null : {});
  const [preview, setPreview] = useState<AdminAd | null>(null);
  const [rotation, setRotation] = useState(placement.rotationSec);
  const [enabled, setEnabled] = useState(placement.enabled);
  const [showBlank, setShowBlank] = useState(placement.showBlank ?? true);
  const sidePanel = placement.key === 'stage-left' || placement.key === 'stage-right';
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (task: () => Promise<unknown>, done = '') => {
    setError(''); setNotice('');
    try { await task(); onChanged(); if (done) setNotice(done); } catch (e) { setError(errorMessage(e)); }
  };
  const act = (a: AdminAd, action: 'publish' | 'pause' | 'resume') => run(() => api.post(`/admin/ads/${a._id}/action`, { action }), action === 'pause' ? 'Paused.' : 'Published. It shows on the website within a minute.');

  return (
    <>
      <Modal title={placement.label} onClose={onClose}>
        {!placement.enabled && !enabled && <div className="mb-3"><Alert tone="info">This area is switched off. Turn it on under “Area settings” so its ads show.</Alert></div>}
        {form ? (
          <AdForm placement={placement} ad={form.ad} rooms={rooms} onCancel={() => (ads.length ? setForm(null) : onClose())}
            onDone={(saved) => { setForm(null); onChanged(); setNotice(`Saved. ${HELP[saved.state] ?? ''}`); }} />
        ) : (
          <div className="space-y-4">
            {notice && <Alert tone="success">{notice}</Alert>}
            {error && <Alert>{error}</Alert>}
            <ul className="space-y-2">
              {ads.map((a) => (
                <li key={a._id} className="rounded-xl border border-line/70 bg-slate2 p-3">
                  <div className="flex items-center gap-3">
                    {a.image || a.sponsor?.logo ? <img src={assetUrl(a.image || a.sponsor!.logo)} alt="" className="h-12 w-20 shrink-0 rounded-lg border border-line/60 object-contain" /> : <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-ice/[0.05] text-[10px] text-soft">{a.video ? 'Video' : 'Text'}</span>}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a.name || a.title || a.sponsor?.name || 'Advertisement'} <StateBadge state={a.state} /></p>
                      <p className="text-xs text-soft">{HELP[a.state]}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="btn-sm" onClick={() => setForm({ ad: a })}>Edit</button>
                    <button type="button" className="btn-sm" onClick={() => setPreview(a)}>Preview</button>
                    {a.status === 'published'
                      ? <button type="button" className="btn-sm" onClick={() => act(a, 'pause')}>Pause</button>
                      : <button type="button" className="btn-sm" onClick={() => act(a, a.status === 'paused' ? 'resume' : 'publish')}>{a.status === 'paused' ? 'Resume' : 'Publish'}</button>}
                    <button type="button" className="btn-sm" onClick={() => window.confirm('Delete this advertisement and its statistics? This cannot be undone.') && run(() => api.delete(`/admin/ads/${a._id}`), 'Deleted.')}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>

            <button type="button" className="btn-primary w-full" onClick={() => setForm({})}>＋ Add another here</button>

          </div>
        )}
        <details className="mt-4 rounded-xl border border-line/70 p-3 text-sm" open={sidePanel}>
          <summary className="cursor-pointer font-semibold">Area settings</summary>
          <div className="mt-3 flex flex-wrap items-end gap-4">
            {placement.kind !== 'ticker' && <Field label="Switch ads every (seconds)"><input className="input !w-32" type="number" min={1} max={120} value={rotation} onChange={(e) => setRotation(Number(e.target.value))} /></Field>}
            <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Show this area on the website</label>
            {sidePanel && <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={showBlank} disabled={!enabled} onChange={(e) => setShowBlank(e.target.checked)} />Show a black blank space when there is no advertisement</label>}
            <button type="button" className="btn-ghost" onClick={() => run(() => api.put(`/admin/ads/placements/${placement.key}`, { rotationSec: rotation || placement.defaultRotationSec, enabled, showBlank }), 'Area settings saved.')}>Save settings</button>
          </div>
          {form && notice && <p role="status" className="mt-2 font-semibold text-emerald-700">{notice}</p>}
          {form && error && <p role="alert" className="mt-2 font-semibold text-red-700">{error}</p>}
        </details>
      </Modal>
      {preview && (
        <Modal title="Preview" onClose={() => setPreview(null)}>
          <div className={placement.kind === 'vertical' ? 'mx-auto h-[26rem] w-56' : 'w-full'}>
            <AdRenderer placement={preview.placement} ads={[toPublicAd(preview)]} rotationSec={placement.rotationSec} preview />
          </div>
        </Modal>
      )}
    </>
  );
}
