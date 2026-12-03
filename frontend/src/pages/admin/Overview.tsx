import { PageHead } from '../../components/admin';
import { Async } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';

export interface Stats {
  totalRegistrations: number; approved: number; pending: number; rejected: number;
  availableSeats: number;
  tickets: { name: string; capacity: number; available: number }[];
  rooms: { id: string; name: string; capacity: number; occupancy: number }[];
  countries: { country: string; count: number }[];
}

export function Bars({ title, items, empty }: { title: string; items: { label: string; value: number; max: number; text: string }[]; empty: string }) {
  return (
    <section className="glass p-5">
      <h2 className="mb-4 font-semibold">{title}</h2>
      {items.length === 0 && <p className="text-sm text-white/50">{empty}</p>}
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.label}>
            <div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{i.label}</span><span className="shrink-0 text-white/50">{i.text}</span></div>
            <div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-gold" style={{ width: `${i.max ? Math.min(100, (i.value / i.max) * 100) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Overview() {
  const { data, loading, error, reload } = useFetch<Stats>('/admin/dashboard');
  const cards: [string, string | number][] = data
    ? [
        ['Total registrations', data.totalRegistrations],
        ['Approved participants', data.approved],
        ['Pending applications', data.pending],
        ['Rejected applications', data.rejected],
        ['Available seats', data.availableSeats],
        ['Room occupancy', `${data.rooms.reduce((n, r) => n + r.occupancy, 0)} / ${data.rooms.reduce((n, r) => n + r.capacity, 0)}`],
      ]
    : [];
  return (
    <>
      <PageHead title="Overview"><button className="btn-sm" onClick={reload}>Refresh</button></PageHead>
      <Async loading={loading} error={error} retry={reload} empty={data ? false : undefined}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-3">
          {cards.map(([name, value]) => (
            <div key={name} className="glass p-4">
              <p className="text-xs text-white/50">{name}</p>
              <p className="mt-1 break-words font-display text-2xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
        {data && (
          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <Bars title="Seats filled" empty="Create a ticket to begin." items={data.tickets.map((t) => ({ label: t.name, value: t.capacity - t.available, max: t.capacity, text: `${t.capacity - t.available} / ${t.capacity}` }))} />
            <Bars title="Room occupancy" empty="No rooms yet." items={data.rooms.map((r) => ({ label: r.name, value: r.occupancy, max: r.capacity, text: `${r.occupancy} / ${r.capacity}` }))} />
            <Bars title="Registrations by country" empty="No registrations yet." items={data.countries.slice(0, 8).map((c) => ({ label: c.country, value: c.count, max: data.countries[0].count, text: String(c.count) }))} />
          </div>
        )}
      </Async>
    </>
  );
}
