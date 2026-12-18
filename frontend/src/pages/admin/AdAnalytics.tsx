import { useEffect, useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Async, Field } from '../../components/ui';
import { api, errorMessage } from '../../services/api';
import { AdminSponsor, StateBadge, downloadFile } from './adShared';

interface Row { impressions: number; clicks: number; ctr: number; videoStarts: number; videoCompletes: number; completionRate: number }
interface Data {
  range: { from: string; to: string };
  totals: Row & { totalSponsors: number; activeSponsors: number; sponsorsWithLiveAds: number; activeAds: number; scheduledAds: number; expiredAds: number; uniqueViewers: number };
  ads: (Row & { id: string; title: string; sponsor: string; placementLabel: string; state: string; uniqueViewers: number })[];
  sponsors: (Row & { key: string; name: string; ads: number; liveAds: number })[];
  placements: (Row & { key: string; name: string; ads: number; liveAds: number })[];
  daily: { day: string; impressions: number; clicks: number }[];
}
const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const num = (n: number) => n.toLocaleString();

const Card = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="glass p-4"><p className="text-xs font-semibold uppercase tracking-wider text-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-ice">{value}</p>{hint && <p className="text-xs text-soft">{hint}</p>}</div>
);

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number | JSX.Element)[][] }) {
  return (
    <div className="glass overflow-x-auto">
      <h2 className="px-4 pt-4 text-base font-semibold">{title}</h2>
      <table className="mt-2 w-full min-w-[40rem] text-left text-sm">
        <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{head.map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.length ? rows.map((r, i) => <tr key={i} className="border-b border-line/40">{r.map((c, j) => <td key={j} className="px-4 py-2">{c}</td>)}</tr>) : <tr><td className="px-4 py-5 text-soft" colSpan={head.length}>No data yet.</td></tr>}</tbody>
      </table>
    </div>
  );
}

/** Advertisement analytics and downloadable sponsor reports. */
export default function AdAnalytics() {
  const [from, setFrom] = useState(day(-29));
  const [to, setTo] = useState(day());
  const [sponsorId, setSponsorId] = useState('');
  const [sponsors, setSponsors] = useState<AdminSponsor[]>([]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const params = { from, to, ...(sponsorId ? { sponsorId } : {}) };

  useEffect(() => { api.get('/admin/sponsors').then((r) => setSponsors(r.data.data), () => undefined); }, []);
  useEffect(() => {
    setError('');
    api.get('/admin/ads/analytics', { params }).then((r) => setData(r.data.data), (e) => setError(errorMessage(e)));
  }, [from, to, sponsorId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function download(format: 'xlsx' | 'pdf') {
    setBusy(format);
    setError('');
    try { await downloadFile('/admin/ads/report', { ...params, format }, `beyond-sponsor-report-${from}-to-${to}.${format}`); } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  }
  const t = data?.totals;
  const peak = Math.max(1, ...(data?.daily ?? []).map((d) => d.impressions));

  return (
    <div>
      <PageHead title="Advertisement Analytics & Reports">
        <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={() => download('xlsx')}>{busy === 'xlsx' ? 'Preparing…' : 'Download Excel'}</button>
        <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => download('pdf')}>{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button>
      </PageHead>
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <Field label="From"><input type="date" className="input" max={to} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" className="input" min={from} max={day()} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Sponsor">
          <select className="input" value={sponsorId} onChange={(e) => setSponsorId(e.target.value)}>
            <option value="">All sponsors</option>
            {sponsors.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
        </Field>
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Async loading={!data && !error} error="">
        {data && t && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              <Card label="Total sponsors" value={num(t.totalSponsors)} hint={`${t.activeSponsors} cleared to advertise`} />
              <Card label="Active advertisements" value={num(t.activeAds)} hint={`${t.sponsorsWithLiveAds} sponsors with live ads`} />
              <Card label="Scheduled advertisements" value={num(t.scheduledAds)} />
              <Card label="Expired advertisements" value={num(t.expiredAds)} />
              <Card label="Impressions" value={num(t.impressions)} />
              <Card label="Unique viewers" value={num(t.uniqueViewers)} hint="Anonymous browsers" />
              <Card label="Clicks" value={num(t.clicks)} />
              <Card label="Click-through rate" value={`${t.ctr}%`} />
              <Card label="Video views" value={num(t.videoStarts)} />
              <Card label="Video completion" value={`${t.completionRate}%`} hint={`${num(t.videoCompletes)} completed`} />
            </div>

            <div className="glass p-4">
              <h2 className="mb-3 text-base font-semibold">Impressions per day</h2>
              {data.daily.length ? (
                <div className="flex h-32 items-end gap-1" role="img" aria-label="Impressions per day">
                  {data.daily.map((d) => <div key={d.day} title={`${d.day}: ${d.impressions} impressions, ${d.clicks} clicks`} className="min-w-[3px] flex-1 rounded-t bg-electric/80" style={{ height: `${Math.max(3, (d.impressions / peak) * 100)}%` }} />)}
                </div>
              ) : <p className="text-sm text-soft">No views in this period yet.</p>}
            </div>

            <Table title="Sponsor performance" head={['Sponsor', 'Ads', 'Live', 'Impressions', 'Clicks', 'CTR', 'Video views', 'Completion']}
              rows={data.sponsors.map((s) => [<b>{s.name}</b>, s.ads, s.liveAds, num(s.impressions), num(s.clicks), `${s.ctr}%`, num(s.videoStarts), `${s.completionRate}%`])} />
            <Table title="Placement performance" head={['Placement', 'Ads', 'Live', 'Impressions', 'Clicks', 'CTR', 'Video views', 'Completion']}
              rows={data.placements.map((p) => [<b>{p.name}</b>, p.ads, p.liveAds, num(p.impressions), num(p.clicks), `${p.ctr}%`, num(p.videoStarts), `${p.completionRate}%`])} />
            <Table title="Advertisement performance" head={['Advertisement', 'Sponsor', 'Placement', 'Status', 'Impressions', 'Unique', 'Clicks', 'CTR', 'Video views', 'Completion']}
              rows={data.ads.map((a) => [<b>{a.title}</b>, a.sponsor, a.placementLabel, <StateBadge state={a.state} />, num(a.impressions), num(a.uniqueViewers), num(a.clicks), `${a.ctr}%`, num(a.videoStarts), `${a.completionRate}%`])} />
            <p className="text-xs text-soft">Impressions count each time an advertisement is on screen. Unique viewers are anonymous browsers, not people, and are only counted where the browser allows it.</p>
          </div>
        )}
      </Async>
    </div>
  );
}
