import { useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Async } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { fromZoneInput, toZoneInput } from '../../utils/format';
import { AdminAd, IST, PlacementMeta, StateBadge, adBody } from './adShared';

/** Advertisement Scheduling: when every advertisement starts and ends, across all placements. */
export default function AdSchedule() {
  const ads = useFetch<AdminAd[]>('/admin/ads');
  const meta = useFetch<PlacementMeta[]>('/admin/ads/meta');
  const [edits, setEdits] = useState<Record<string, { startsAt: string | null; endsAt: string | null }>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const label = (k: string) => meta.data?.find((p) => p.key === k)?.label ?? k;
  const order = ['live', 'scheduled', 'awaiting-approval', 'awaiting-payment', 'draft', 'paused', 'inactive', 'expired'];
  const rows = [...(ads.data ?? [])].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));

  async function save(a: AdminAd) {
    setError(''); setNotice('');
    try {
      await api.put(`/admin/ads/${a._id}`, adBody({ ...a, ...edits[a._id] }));
      setEdits(({ [a._id]: _drop, ...rest }) => rest);
      await ads.reload();
      setNotice('Schedule saved.');
    } catch (e) { setError(errorMessage(e)); }
  }

  return (
    <div>
      <PageHead title="Advertisement Scheduling" />
      <p className="mb-5 max-w-2xl text-sm text-soft">Set when each advertisement starts and stops. Times are in India Standard Time (IST). An advertisement outside its dates is never shown, and expired ones disappear by themselves.</p>
      {notice && <div className="mb-3"><Alert tone="success">{notice}</Alert></div>}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <Async loading={ads.loading && !ads.data} error={ads.error} retry={ads.reload} empty={!rows.length} emptyText="No advertisements yet.">
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{['Advertisement', 'Placement', 'Status', 'Starts', 'Expires', ''].map((c) => <th key={c} className="px-4 py-3 font-medium">{c}</th>)}</tr></thead>
            <tbody>
              {rows.map((a) => {
                const e = edits[a._id] ?? { startsAt: a.startsAt, endsAt: a.endsAt };
                const changed = Boolean(edits[a._id]);
                return (
                  <tr key={a._id} className="border-b border-line/40 align-top">
                    <td className="px-4 py-3"><b>{a.title || a.sponsor?.name}</b><p className="text-xs text-soft">{a.sponsor?.name}</p></td>
                    <td className="px-4 py-3 text-xs">{label(a.placement)}</td>
                    <td className="px-4 py-3"><StateBadge state={a.state} /></td>
                    <td className="px-4 py-3"><input type="datetime-local" aria-label={`Start of ${a.title || a.sponsor?.name}`} className="input !min-h-[38px]" value={toZoneInput(e.startsAt ?? undefined, IST)} onChange={(ev) => setEdits({ ...edits, [a._id]: { ...e, startsAt: fromZoneInput(ev.target.value, IST) || null } })} /></td>
                    <td className="px-4 py-3"><input type="datetime-local" aria-label={`Expiry of ${a.title || a.sponsor?.name}`} className="input !min-h-[38px]" value={toZoneInput(e.endsAt ?? undefined, IST)} onChange={(ev) => setEdits({ ...edits, [a._id]: { ...e, endsAt: fromZoneInput(ev.target.value, IST) || null } })} /></td>
                    <td className="px-4 py-3">{changed && <button type="button" className="btn-sm" onClick={() => save(a)}>Save</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Async>
    </div>
  );
}
