import { useMemo, useState } from 'react';
import { PageHead } from '../../components/admin';
import AdLayoutMap, { ZoneInfo } from '../../components/adminads/AdLayoutMap';
import ZonePanel from '../../components/adminads/ZonePanel';
import { Alert, Async } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import AdAnalytics from './AdAnalytics';
import AdHistory from './AdHistory';
import AdSchedule from './AdSchedule';
import SponsorsAdmin from './Sponsors';
import VideoAds from './VideoAds';
import type { AdminAd, AdminSponsor, PlacementMeta } from './adShared';

const TABS = [['layout', 'Layout'], ['sponsors', 'Sponsors'], ['schedule', 'Scheduling'], ['videos', 'Videos'], ['analytics', 'Analytics'], ['history', 'History']] as const;
export type HubTab = (typeof TABS)[number][0];

/** The Layout tab: a drawing of the website. Click an area, fill in the sponsor and the ad, and it goes live. */
function LayoutTab() {
  const meta = useFetch<PlacementMeta[]>('/admin/ads/meta');
  const ads = useFetch<AdminAd[]>('/admin/ads');
  const sponsors = useFetch<AdminSponsor[]>('/admin/sponsors');
  const cats = useFetch<{ key: string; name: string }[]>('/admin/sponsor-categories');
  const rooms = useFetch<{ _id: string; name: string }[]>('/admin/virtual/rooms');
  const [open, setOpen] = useState('');

  const zones = useMemo(() => {
    const out: Record<string, ZoneInfo> = {};
    for (const p of meta.data ?? []) {
      const mine = (ads.data ?? []).filter((a) => a.placement === p.key);
      const live = mine.filter((a) => a.state === 'live').length;
      out[p.key] = { total: mine.length, live, state: !p.enabled ? 'off' : live ? 'live' : mine.length ? 'waiting' : 'empty' };
    }
    return out;
  }, [meta.data, ads.data]);
  const labels = Object.fromEntries((meta.data ?? []).map((p) => [p.key, p.label]));
  const placement = meta.data?.find((p) => p.key === open);
  const reload = () => { ads.reload(); sponsors.reload(); meta.reload(); };
  const totalLive = Object.values(zones).reduce((n, z) => n + z.live, 0);
  const waiting = Object.values(zones).filter((z) => z.state === 'waiting').length;

  return (
    <Async loading={(meta.loading && !meta.data) || (ads.loading && !ads.data)} error={meta.error || ads.error} retry={reload}>
      <p className="mb-4 max-w-3xl text-sm text-soft">
        This is your website. <b>Click any area</b> to add or change what shows there: pick the sponsor, add the banner or text, press <b>Save &amp; go live</b>. Sponsor details (logo, website, payment) are filled in the same place.
      </p>
      <div className="mb-5 flex flex-wrap gap-2 text-sm">
        <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">{totalLive} live ad{totalLive === 1 ? '' : 's'}</span>
        {waiting > 0 && <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-semibold text-amber-800">{waiting} area{waiting === 1 ? '' : 's'} not live yet</span>}
        <a className="btn-sm" href="/" target="_blank" rel="noopener noreferrer">View website ↗</a>
      </div>
      <div className="mx-auto max-w-3xl"><AdLayoutMap zones={zones} labels={labels} onPick={setOpen} /></div>
      {placement && (
        <ZonePanel key={placement.key} placement={placement} ads={(ads.data ?? []).filter((a) => a.placement === placement.key)} sponsors={sponsors.data ?? []} categories={cats.data ?? []} rooms={rooms.data ?? []}
          onClose={() => setOpen('')} onChanged={reload} />
      )}
    </Async>
  );
}

/** Advertisements & Sponsors: one section for the layout, the sponsors, scheduling, videos, analytics and history. */
export default function AdsHub({ tab: initial = 'layout' }: { tab?: HubTab }) {
  const [tab, setTab] = useState<HubTab>(initial);
  return (
    <div>
      <PageHead title="Advertisements & Sponsors" />
      <div role="tablist" aria-label="Advertisements and sponsors" className="-mx-1 mb-6 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-slate2 p-1">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === k ? 'bg-electric text-white' : 'text-ice hover:bg-ice/[0.05]'}`}>{label}</button>
        ))}
      </div>
      {tab === 'layout' && <LayoutTab />}
      {tab === 'sponsors' && <SponsorsAdmin />}
      {tab === 'schedule' && <AdSchedule />}
      {tab === 'videos' && <VideoAds />}
      {tab === 'analytics' && <AdAnalytics />}
      {tab === 'history' && <AdHistory />}
      {!TABS.some(([k]) => k === tab) && <Alert>Unknown tab.</Alert>}
    </div>
  );
}
