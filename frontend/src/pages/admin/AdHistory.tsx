import { PageHead } from '../../components/admin';
import { Async } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { IST } from './adShared';

interface Entry { _id: string; at: string; admin: string; action: string; target: string; detail?: { changed?: string[]; name?: string; placement?: string; from?: string; type?: string; format?: string } }
const LABEL: Record<string, string> = {
  'ad.create': 'Created an advertisement', 'ad.update': 'Edited an advertisement', 'ad.publish': 'Published', 'ad.resume': 'Resumed', 'ad.pause': 'Paused', 'ad.approve': 'Approved material', 'ad.reject': 'Rejected material',
  'ad.duplicate': 'Duplicated', 'ad.delete': 'Deleted an advertisement', 'ad.media': 'Uploaded media', 'ad.placement': 'Changed a placement setting', 'ad.report': 'Downloaded a report',
  'sponsor.create': 'Added a sponsor', 'sponsor.update': 'Edited a sponsor', 'sponsor.delete': 'Deleted a sponsor', 'sponsor.category.create': 'Added a category', 'sponsor.category.delete': 'Removed a category',
};

/** Advertisement History: who changed what, and when. */
export default function AdHistory() {
  const log = useFetch<Entry[]>('/admin/ads/history');
  return (
    <div>
      <PageHead title="Advertisement History" />
      <p className="mb-5 max-w-2xl text-sm text-soft">Every change to sponsors, advertisements and placements, newest first. Times are in IST.</p>
      <Async loading={log.loading && !log.data} error={log.error} retry={log.reload} empty={!log.data?.length} emptyText="Nothing has been changed yet.">
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{['When (IST)', 'Who', 'What', 'Details'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {log.data?.map((e) => (
                <tr key={e._id} className="border-b border-line/40 align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-xs">{new Date(e.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', timeZone: IST })}</td>
                  <td className="px-4 py-2 text-xs">{e.admin}</td>
                  <td className="px-4 py-2">{LABEL[e.action] ?? e.action}</td>
                  <td className="px-4 py-2 text-xs text-soft">{[e.detail?.name, e.detail?.placement, e.detail?.changed?.length ? `Changed: ${e.detail.changed.join(', ')}` : '', e.target && !e.detail?.name ? e.target : ''].filter(Boolean).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Async>
    </div>
  );
}
