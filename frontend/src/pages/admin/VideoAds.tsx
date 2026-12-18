import { useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Async } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';
import { AdForm, Preview } from './Ads';
import { AdminAd, AdminSponsor, PlacementMeta, StateBadge, adBody } from './adShared';

interface Perf { id: string; videoStarts: number; videoCompletes: number; completionRate: number; impressions: number }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '—');

/** Video Advertisement Management: promotional videos, their playback settings and how they perform. */
export default function VideoAds() {
  const ads = useFetch<AdminAd[]>('/admin/ads', { video: 'true' });
  const meta = useFetch<PlacementMeta[]>('/admin/ads/meta');
  const sponsors = useFetch<AdminSponsor[]>('/admin/sponsors');
  const perf = useFetch<{ ads: Perf[] }>('/admin/ads/analytics');
  const rooms = useFetch<{ _id: string; name: string }[]>('/admin/virtual/rooms');
  const [form, setForm] = useState<{ ad: Partial<AdminAd>; placement: PlacementMeta } | null>(null);
  const [preview, setPreview] = useState<{ ad: AdminAd; placement: PlacementMeta } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const placement = (k: string) => meta.data?.find((p) => p.key === k);
  const stats = new Map((perf.data?.ads ?? []).map((a) => [a.id, a]));
  const run = async (task: () => Promise<unknown>, done = '') => { setError(''); setNotice(''); try { await task(); await ads.reload(); if (done) setNotice(done); } catch (e) { setError(errorMessage(e)); } };
  const videoPlacements = (meta.data ?? []).filter((p) => !['logos', 'ticker', 'badge'].includes(p.kind));

  return (
    <div>
      <PageHead title="Video Advertisement Management">
        <button type="button" className="btn-primary" onClick={() => { const p = placement('session-break') ?? videoPlacements[0]; if (p) setForm({ ad: { format: 'video' }, placement: p }); }}>Add video advertisement</button>
      </PageHead>
      <p className="mb-5 max-w-3xl text-sm text-soft">
        Videos play muted by default. The <b>Live Session Breaks</b> placement is only shown while no session is live on the Main Stage, so a keynote is never interrupted. Start and Stop switch a video on or off at once; schedule start and expiry times in the advertisement's Edit form.
      </p>
      {notice && <div className="mb-3"><Alert tone="success">{notice}</Alert></div>}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <Async loading={(ads.loading && !ads.data) || (meta.loading && !meta.data)} error={ads.error || meta.error} retry={() => { ads.reload(); meta.reload(); }} empty={!ads.data?.length} emptyText="No video advertisements yet. Add one, or add a video to any advertisement.">
        <ul className="space-y-3">
          {ads.data?.map((a) => {
            const p = placement(a.placement);
            const st = stats.get(a._id);
            const external = !a.video.startsWith('/api/');
            return (
              <li key={a._id} className="glass space-y-3 p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {a.thumbnail || a.image ? <img src={assetUrl(a.thumbnail || a.image)} alt="" className="h-14 w-24 shrink-0 rounded-lg border border-line/60 object-cover" /> : <span className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg bg-ice/[0.05] text-[10px] text-soft">Video</span>}
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{a.name || a.title || a.sponsor?.name} <StateBadge state={a.state} /></p>
                      <p className="truncate text-xs text-soft">{a.sponsor?.name} · {p?.label} · {external ? 'External link' : 'Uploaded file'}{a.videoDurationSec ? ` · ${a.videoDurationSec}s` : ''}</p>
                      <p className="truncate text-xs text-soft">{when(a.startsAt)} → {a.endsAt ? when(a.endsAt) : 'no expiry'} (IST)</p>
                    </div>
                  </div>
                  <dl className="grid grid-cols-3 gap-4 text-center text-xs lg:w-72">
                    <div><dt className="text-soft">Views</dt><dd className="text-base font-bold">{external ? '—' : (st?.videoStarts ?? 0).toLocaleString()}</dd></div>
                    <div><dt className="text-soft">Completed</dt><dd className="text-base font-bold">{external ? '—' : (st?.videoCompletes ?? 0).toLocaleString()}</dd></div>
                    <div><dt className="text-soft">Completion</dt><dd className="text-base font-bold">{external ? '—' : `${st?.completionRate ?? 0}%`}</dd></div>
                  </dl>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line/50 pt-3">
                  {a.status === 'published'
                    ? <button type="button" className="btn-sm" onClick={() => run(() => api.post(`/admin/ads/${a._id}/action`, { action: 'pause' }), 'Stopped.')}>Stop</button>
                    : <button type="button" className="btn-sm" onClick={() => run(() => api.post(`/admin/ads/${a._id}/action`, { action: a.status === 'paused' ? 'resume' : 'publish' }), 'Started. It shows on the website within a minute.')}>Start</button>}
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-[#2057A6]" checked={a.autoplay} onChange={(e) => run(() => api.put(`/admin/ads/${a._id}`, adBody({ ...a, autoplay: e.target.checked })))} />Play automatically</label>
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-[#2057A6]" checked={a.muted} onChange={(e) => run(() => api.put(`/admin/ads/${a._id}`, adBody({ ...a, muted: e.target.checked })))} />Muted</label>
                  <span className="flex-1" />
                  {p && <button type="button" className="btn-sm" onClick={() => setPreview({ ad: a, placement: p })}>Preview</button>}
                  {p && <button type="button" className="btn-sm" onClick={() => setForm({ ad: a, placement: p })}>Edit</button>}
                  <button type="button" className="btn-sm" onClick={() => run(() => api.post(`/admin/ads/${a._id}/duplicate`), 'Duplicated as a draft.')}>Duplicate</button>
                  <button type="button" className="btn-sm" onClick={() => window.confirm('Delete this video advertisement and its statistics?') && run(() => api.delete(`/admin/ads/${a._id}`), 'Deleted.')}>Delete</button>
                </div>
                {external && <p className="text-xs text-soft">An external video plays in its own frame (YouTube or Vimeo), so its views and completions cannot be measured here.</p>}
              </li>
            );
          })}
        </ul>
      </Async>
      {form && <AdForm ad={form.ad} placement={form.placement} sponsors={sponsors.data ?? []} rooms={rooms.data ?? []} mediaOnly={false} onClose={() => setForm(null)} onSaved={() => { setForm(null); setNotice('Saved.'); ads.reload(); perf.reload(); }} />}
      {preview && <Preview ad={preview.ad} placement={preview.placement} onClose={() => setPreview(null)} />}
    </div>
  );
}
