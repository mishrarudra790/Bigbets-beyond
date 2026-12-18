import { FormEvent, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdRenderer } from '../../components/ads/AdView';
import { PageHead } from '../../components/admin';
import { Alert, Async, Field, Modal } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';
import { fromZoneInput, toZoneInput } from '../../utils/format';
import { AdminAd, AdminSponsor, FORMATS, IST, MediaPicker, PlacementMeta, StateBadge, adBody, toPublicAd } from './adShared';

type RoomOption = { _id: string; name: string };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** Add, edit or replace the media of one advertisement. */
export function AdForm({ ad, placement, sponsors, rooms, mediaOnly, onClose, onSaved }: { ad: Partial<AdminAd>; placement: PlacementMeta; sponsors: AdminSponsor[]; rooms: RoomOption[]; mediaOnly: boolean; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Partial<AdminAd>>({ priority: 0, order: 0, active: true, publishMode: 'auto', durationSec: 0, format: 'image', approval: 'approved', autoplay: true, muted: true, ...ad, placement: placement.key });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<AdminAd>) => setV((x) => ({ ...x, ...patch }));
  const logos = placement.kind === 'logos';
  const banner = placement.kind === 'banner' || placement.kind === 'inline';
  const vertical = placement.kind === 'vertical';
  const ticker = placement.kind === 'ticker';
  const fmt = v.format ?? 'image';
  const showImages = !logos && !ticker && placement.kind !== 'badge' && ['image', 'gif', 'card', 'offer', 'video', 'external-video'].includes(fmt);
  const showVideo = !logos && !ticker && placement.kind !== 'badge' && (fmt === 'video' || fmt === 'external-video');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const b = adBody(v);
      if (ad._id) await api.put(`/admin/ads/${ad._id}`, b); else await api.post('/admin/ads', b);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={mediaOnly ? 'Replace media' : ad._id ? 'Edit advertisement' : 'Add new advertisement'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-lg bg-ice/[0.04] p-3 text-xs text-soft"><b className="text-ice">{placement.label}</b> · {placement.size}</p>
        {!mediaOnly && (
          <>
            <Field label="Advertisement name" hint="Only you see this. It is how the ad is listed here and in reports."><input className="input" maxLength={120} value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
            {!logos && !ticker && placement.kind !== 'badge' && (
              <Field label="Advertisement format">
                <select className="input" value={fmt} onChange={(e) => set({ format: e.target.value })}>{FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select>
              </Field>
            )}
            <Field label="Sponsor" hint="Add sponsors first under Sponsorship Management.">
              <select className="input" required value={v.sponsorId ?? ''} onChange={(e) => set({ sponsorId: e.target.value })}>
                <option value="">Choose a sponsor…</option>
                {sponsors.map((s) => <option key={s._id} value={s._id}>{s.name}{s.active ? '' : ' (off)'}</option>)}
              </select>
            </Field>
            {placement.key === 'small-room' && (
              <Field label="Room" hint="Leave on “All rooms” to show it on every small room.">
                <select className="input" value={v.roomId ?? ''} onChange={(e) => set({ roomId: e.target.value || null })}>
                  <option value="">All rooms</option>
                  {rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
                </select>
              </Field>
            )}
            {!logos && <Field label={ticker ? 'Message' : 'Title'} hint={placement.kind === 'badge' ? 'Replaces the “Powered by” wording. Optional.' : banner || vertical ? 'Shown over the creative. Leave empty if the image already carries its own text.' : undefined}><input className="input" maxLength={150} required={ticker} value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} /></Field>}
            {!logos && !ticker && placement.kind !== 'badge' && <Field label="Description"><textarea className="input" rows={2} maxLength={400} value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>}
            <Field label="Destination URL" hint="Opens in a new tab. Must start with https://. Empty uses the sponsor's website."><input className="input" type="url" placeholder="https://" value={v.linkUrl ?? ''} onChange={(e) => set({ linkUrl: e.target.value.trim() })} /></Field>
            {(banner || vertical) && <Field label="Button text" hint="Leave empty for no button."><input className="input" maxLength={30} placeholder="Learn More" value={v.buttonText ?? ''} onChange={(e) => set({ buttonText: e.target.value })} /></Field>}
          </>
        )}
        {showImages && (
          <>
            <MediaPicker kind="image" label={showVideo ? 'Thumbnail / poster image (optional)' : fmt === 'gif' ? 'Desktop banner (GIF)' : 'Desktop banner (image or GIF)'} hint={`JPG, PNG, WebP or GIF up to 5 MB.${showVideo ? ' Shown before the video plays.' : ` Recommended ${placement.size}.`}`} value={showVideo ? (v.thumbnail ?? '') : (v.image ?? '')} onChange={(url) => set(showVideo ? { thumbnail: url } : { image: url })} />
            {!showVideo && <MediaPicker kind="image" label="Mobile banner (optional)" hint="Shown on phones. If empty, the desktop banner is used." value={v.mobileImage ?? ''} onChange={(mobileImage) => set({ mobileImage })} />}
          </>
        )}
        {showVideo && (
          <>
            <MediaPicker kind="video" label={fmt === 'external-video' ? 'External video link' : 'Promotional video'} hint={fmt === 'external-video' ? 'A YouTube or Vimeo link. Only these hosts are accepted. Views and completions cannot be measured for them.' : 'MP4 or WebM, up to about 4 MB on the hosted site. For longer videos, paste a direct https link to the file.'} value={v.video ?? ''} onChange={(video) => set({ video, format: /^\/api\//.test(video) ? 'video' : video ? 'external-video' : fmt })} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Video length (s)" hint="Used as the display time when no duration is set"><input className="input" type="number" min={0} max={3600} value={v.videoDurationSec ?? 0} onChange={(e) => set({ videoDurationSec: Number(e.target.value) })} /></Field>
              <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={v.autoplay !== false} onChange={(e) => set({ autoplay: e.target.checked })} />Play automatically</label>
              <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={v.muted !== false} onChange={(e) => set({ muted: e.target.checked })} />Muted (recommended)</label>
            </div>
          </>
        )}
        {logos && <p className="rounded-lg bg-ice/[0.04] p-3 text-xs text-soft">This placement shows the sponsor's logo from Sponsor Management; no other artwork is needed.</p>}
        {!mediaOnly && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              {!logos && !ticker && <Field label="Display duration (s)" hint="0 = the placement's speed"><input className="input" type="number" min={0} max={120} value={v.durationSec ?? 0} onChange={(e) => set({ durationSec: Number(e.target.value) })} /></Field>}
              <Field label="Priority (0–100)" hint="Higher shows first"><input className="input" type="number" min={0} max={100} value={v.priority ?? 0} onChange={(e) => set({ priority: Number(e.target.value) })} /></Field>
              <Field label="Order" hint="Among equal priority"><input className="input" type="number" min={0} value={v.order ?? 0} onChange={(e) => set({ order: Number(e.target.value) })} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start (IST)" hint="India Standard Time. Empty = immediately"><input className="input" type="datetime-local" value={toZoneInput(v.startsAt ?? undefined, IST)} onChange={(e) => set({ startsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
              <Field label="Expiry (IST)" hint="Removed automatically after this. Empty = never"><input className="input" type="datetime-local" value={toZoneInput(v.endsAt ?? undefined, IST)} onChange={(e) => set({ endsAt: fromZoneInput(e.target.value, IST) || null })} /></Field>
            </div>
            <Field label="Publishing">
              <select className="input" value={v.publishMode} onChange={(e) => set({ publishMode: e.target.value as 'auto' | 'manual' })}>
                <option value="auto">Automatic: goes live as soon as it is saved</option><option value="manual">Manual: stays a draft until I press Publish</option>
              </select>
            </Field>
            <Field label="Promotional material" hint="Only approved material can go live.">
              <select className="input" value={v.approval} onChange={(e) => set({ approval: e.target.value as AdminAd['approval'] })}><option value="approved">Approved</option><option value="pending">Awaiting approval</option><option value="rejected">Rejected</option></select>
            </Field>
            <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={v.active !== false} onChange={(e) => set({ active: e.target.checked })} />Active</label>
          </>
        )}
        {error && <Alert>{error}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save advertisement'}</button>
      </form>
    </Modal>
  );
}

export function Preview({ ad, placement, onClose }: { ad: AdminAd; placement: PlacementMeta; onClose: () => void }) {
  const vertical = placement.kind === 'vertical';
  return (
    <Modal title="Preview" onClose={onClose}>
      <p className="mb-3 text-xs text-soft">This is how the advertisement looks on the website. Clicks here are not counted.</p>
      <div className={vertical ? 'mx-auto h-[26rem] w-56' : 'w-full'}>
        <AdRenderer placement={ad.placement} ads={[toPublicAd(ad)]} rotationSec={placement.rotationSec} preview />
      </div>
      {ad.state !== 'live' && <p className="mt-3 text-xs text-amber-700">It is not live yet: status “{ad.state}”.</p>}
    </Modal>
  );
}

/** Advertisement Management: every placement has its own settings and its own list of ads. */
export default function AdsAdmin() {
  const meta = useFetch<PlacementMeta[]>('/admin/ads/meta');
  const ads = useFetch<AdminAd[]>('/admin/ads');
  const sponsors = useFetch<AdminSponsor[]>('/admin/sponsors');
  const rooms = useFetch<RoomOption[]>('/admin/virtual/rooms');
  const [key, setKey] = useState('banner');
  const [form, setForm] = useState<{ ad: Partial<AdminAd>; mediaOnly: boolean } | null>(null);
  const [preview, setPreview] = useState<AdminAd | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const placements = meta.data ?? [];
  const placement = placements.find((p) => p.key === key) ?? placements[0];
  const mine = useMemo(() => (ads.data ?? []).filter((a) => a.placement === placement?.key), [ads.data, placement]);
  const [settings, setSettings] = useState<{ key: string; rotationSec: number; enabled: boolean } | null>(null);
  const current = settings?.key === placement?.key ? settings : placement ? { key: placement.key, rotationSec: placement.rotationSec, enabled: placement.enabled } : null;
  const groups = [...new Set(placements.map((p) => p.group))];

  const run = async (task: () => Promise<unknown>, done = '') => {
    setError(''); setNotice('');
    try { await task(); await ads.reload(); if (done) setNotice(done); } catch (e) { setError(errorMessage(e)); }
  };
  const act = (a: AdminAd, action: 'publish' | 'pause' | 'resume' | 'approve' | 'reject') => run(() => api.post(`/admin/ads/${a._id}/action`, { action }), action === 'pause' ? 'Paused. It no longer shows on the website.' : action === 'approve' ? 'Material approved.' : action === 'reject' ? 'Material rejected. It will not be shown.' : 'Published. It shows on the website within a minute.');
  const duplicate = (a: AdminAd) => run(() => api.post(`/admin/ads/${a._id}/duplicate`), 'Duplicated as a draft. Edit it and press Publish when it is ready.');

  return (
    <div>
      <PageHead title="Advertisement Management">
        <Link to="/admin/dashboard/sponsors" className="btn-ghost">Sponsorship</Link>
        <Link to="/admin/dashboard/video-ads" className="btn-ghost">Video ads</Link>
        <Link to="/admin/dashboard/ad-history" className="btn-ghost">History</Link>
        <Link to="/admin/dashboard/ad-schedule" className="btn-ghost">Scheduling</Link>
        <Link to="/admin/dashboard/ad-analytics" className="btn-ghost">Analytics</Link>
      </PageHead>
      <Async loading={(meta.loading && !meta.data) || (ads.loading && !ads.data)} error={meta.error || ads.error} retry={() => { meta.reload(); ads.reload(); }}>
        {placement && current && (
          <div className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]">
            <nav aria-label="Placements" className="space-y-4">
              {groups.map((g) => (
                <div key={g}>
                  <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-soft">{g}</p>
                  {placements.filter((p) => p.group === g).map((p) => {
                    const list = (ads.data ?? []).filter((a) => a.placement === p.key);
                    const live = list.filter((a) => a.state === 'live').length;
                    return (
                      <button key={p.key} type="button" aria-current={p.key === placement.key} onClick={() => { setKey(p.key); setNotice(''); setError(''); }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${p.key === placement.key ? 'bg-electric font-semibold text-white' : 'text-ice hover:bg-ice/[0.05]'}`}>
                        <span>{p.label}</span>
                        <span className={`shrink-0 rounded-full px-2 text-xs ${p.key === placement.key ? 'bg-white/20' : 'bg-ice/[0.07] text-soft'}`}>{live}/{list.length}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="min-w-0 space-y-5">
              <div className="glass p-5">
                <h2 className="text-lg font-semibold">{placement.label}</h2>
                <p className="text-sm text-soft">Creative: {placement.size}. Changes here only affect this placement.</p>
                <div className="mt-4 flex flex-wrap items-end gap-4">
                  {placement.kind !== 'ticker' && (
                    <Field label="Rotation speed (seconds)" hint={`Default ${placement.defaultRotationSec}`}>
                      <input className="input !w-36" type="number" min={1} max={120} value={current.rotationSec} onChange={(e) => setSettings({ ...current, rotationSec: Number(e.target.value) })} />
                    </Field>
                  )}
                  <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={current.enabled} onChange={(e) => setSettings({ ...current, enabled: e.target.checked })} />Show this placement on the website</label>
                  <button type="button" className="btn-ghost" onClick={() => run(async () => { await api.put(`/admin/ads/placements/${placement.key}`, { rotationSec: current.rotationSec || placement.defaultRotationSec, enabled: current.enabled }); await meta.reload(); setSettings(null); }, 'Placement settings saved.')}>Save settings</button>
                </div>
                {placement.key === 'ticker' && <p className="mt-3 text-xs text-soft">The strip's scrolling speed and the organisers' own announcements are set under Manage Live News.</p>}
              </div>

              {notice && <Alert tone="success">{notice}</Alert>}
              {error && <Alert>{error}</Alert>}
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">Advertisements ({mine.length})</h3>
                <button type="button" className="btn-primary" onClick={() => setForm({ ad: {}, mediaOnly: false })}>Add New Ad</button>
              </div>
              {!mine.length ? <p className="glass px-5 py-8 text-center text-sm text-soft">No advertisements in this placement yet. While it is empty, nothing is shown on the website.</p> : (
                <ul className="space-y-3">
                  {mine.map((a) => (
                    <li key={a._id} className="glass flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {a.image ? <img src={assetUrl(a.image)} alt="" className="h-14 w-24 shrink-0 rounded-lg border border-line/60 object-cover" />
                          : a.sponsor?.logo ? <img src={assetUrl(a.sponsor.logo)} alt="" className="h-14 w-24 shrink-0 object-contain" /> : <span className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg bg-ice/[0.05] text-[10px] text-soft">{a.video ? 'Video' : 'No media'}</span>}
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{a.name || a.title || a.sponsor?.name || '(untitled)'} <StateBadge state={a.state} /></p>
                          <p className="truncate text-xs text-soft">{a.sponsor?.name} · priority {a.priority} · {a.publishMode === 'auto' ? 'automatic' : 'manual'}</p>
                          <p className="truncate text-xs text-soft">{when(a.startsAt)} → {a.endsAt ? when(a.endsAt) : 'no expiry'}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-sm" onClick={() => setForm({ ad: a, mediaOnly: false })}>Edit</button>
                        <button type="button" className="btn-sm" onClick={() => setPreview(a)}>Preview</button>
                        {a.approval === 'pending' && <button type="button" className="btn-sm" onClick={() => act(a, 'approve')}>Approve</button>}
                        {a.approval !== 'rejected' && a.approval === 'pending' && <button type="button" className="btn-sm" onClick={() => act(a, 'reject')}>Reject</button>}
                        {a.status === 'published'
                          ? <button type="button" className="btn-sm" onClick={() => act(a, 'pause')}>Pause</button>
                          : <button type="button" className="btn-sm" onClick={() => act(a, a.status === 'paused' ? 'resume' : 'publish')}>{a.status === 'paused' ? 'Resume' : 'Publish'}</button>}
                        {placement.kind !== 'logos' && placement.kind !== 'ticker' && placement.kind !== 'badge' && <button type="button" className="btn-sm" onClick={() => setForm({ ad: a, mediaOnly: true })}>Replace</button>}
                        <button type="button" className="btn-sm" onClick={() => duplicate(a)}>Duplicate</button>
                        <button type="button" className="btn-sm" onClick={() => window.confirm('Delete this advertisement and its statistics? This cannot be undone.') && run(() => api.delete(`/admin/ads/${a._id}`), 'Deleted.')}>Delete</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Async>
      {form && placement && <AdForm ad={form.ad} placement={placement} sponsors={sponsors.data ?? []} rooms={rooms.data ?? []} mediaOnly={form.mediaOnly} onClose={() => setForm(null)} onSaved={() => { setForm(null); setNotice('Saved.'); ads.reload(); }} />}
      {preview && placement && <Preview ad={preview} placement={placement} onClose={() => setPreview(null)} />}
    </div>
  );
}
