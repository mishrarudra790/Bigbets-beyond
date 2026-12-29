import { Link } from 'react-router-dom';
import { PageHead } from '../../components/admin';
import { Async } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import type { Message } from './Messages';
import { useAdminSite } from './adminSite';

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
      {items.length === 0 && <p className="text-sm text-soft">{empty}</p>}
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.label}>
            <div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{i.label}</span><span className="shrink-0 text-soft">{i.text}</span></div>
            <div className="h-1.5 rounded bg-ice/[0.07]"><div className="h-full rounded bg-spectrum" style={{ width: `${i.max ? Math.min(100, (i.value / i.max) * 100) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Task = [to: string, title: string, help: string];

/** The big buttons: what an organiser most often comes to do. */
function Tasks({ tasks }: { tasks: Task[] }) {
  const inbox = useFetch<{ messages: Message[] }>('/admin/activity');
  const waiting = inbox.data?.messages.filter((m) => !m.reply).length ?? 0;
  const all: Task[] = [...tasks, ['messages', 'Answer messages', waiting ? `${waiting} waiting for a reply` : 'Nothing waiting']];
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {all.map(([to, title, help]) => (
        <li key={to}>
          <Link to={`/admin/dashboard/${to}`} className="glass block h-full p-5 transition hover:border-neon">
            <span className="block text-lg font-semibold">{title} →</span>
            <span className="mt-1 block text-sm text-soft">{help}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const SUMMIT_TASKS: Task[] = [
  ['registrations', 'See registrations', 'Who has signed up'],
  ['speakers', 'Add a guest or speaker', 'Names, photos and roles'],
];

interface EventCounts { total: number; seats: number; capacity: number; stats: { views: number; joins: number } }

/** A temporary event's Home: its own numbers and buttons, nothing from the summit. */
function EventHome({ id }: { id: string }) {
  const { data, error } = useFetch<EventCounts>(`/admin/temp-events/${id}/registrations`);
  const numbers: [string, string | number][] = data ? [['Registered', data.total], ['Places taken', data.capacity ? `${data.seats} of ${data.capacity}` : data.seats], ['Page visits', data.stats?.views ?? 0], ['Joined', data.stats?.joins ?? 0]] : [];
  return (
    <>
      <Tasks tasks={[[`event-mode/events/${id}`, 'Edit this event', 'Title, date, speakers, agenda and more'], ['registrations', 'See registrations', 'Who has signed up'], ['event-mode', 'Change the live website', 'Summit, a temporary event or the normal website']]} />
      <h2 className="mb-4 mt-10 text-lg font-semibold">This event in numbers</h2>
      {error && <p className="text-sm text-soft">{error}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {numbers.map(([name, value]) => <div key={name} className="glass p-4"><p className="text-xs text-soft">{name}</p><p className="mt-1 font-display text-2xl font-semibold">{value}</p></div>)}
      </div>
    </>
  );
}

export default function Overview() {
  const { user } = useAuth();
  const site = useAdminSite();
  const change: Task = ['event-mode', 'Change the live website', 'Summit, a temporary event or the normal website'];
  const summit: Task[] = user?.role === 'superadmin' ? [...SUMMIT_TASKS, ['event-time', 'Change date & time', 'When the summit starts and ends'], change] : SUMMIT_TASKS;
  return (
    <>
      <PageHead title="What would you like to do?" />
      <div className="max-w-4xl">
        <p className="glass mb-4 p-4 text-sm"><span className="text-soft">Visitors see now:</span> <b>{site.name}</b></p>
        {site.key === 'summit' ? <Tasks tasks={summit} /> : site.key === 'normal' ? <Tasks tasks={[['event-mode', 'Edit the page text & live website', 'The normal website’s title and text'], ['legal', 'Terms & privacy', 'The policies visitors accept']]} /> : <EventHome id={site.key} />}
      </div>
      {site.key === 'summit' && <SummitNumbers />}
    </>
  );
}

function SummitNumbers() {
  const { data, loading, error, reload } = useFetch<Stats>('/admin/dashboard');
  const cards: [string, string | number][] = data
    ? [
        ['Total registrations', data.totalRegistrations],
        ['Confirmed participants', data.approved],
        ['Rejected registrations', data.rejected],
        ['Available seats', data.availableSeats],
        ['Room occupancy', `${data.rooms.reduce((n, r) => n + r.occupancy, 0)} / ${data.rooms.reduce((n, r) => n + r.capacity, 0)}`],
      ]
    : [];
  return (
    <>
      <div className="mb-4 mt-10 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Summit numbers</h2><button className="btn-sm" onClick={reload}>Refresh</button></div>
      <Async loading={loading} error={error} retry={reload} empty={data ? false : undefined}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-3">
          {cards.map(([name, value]) => (
            <div key={name} className="glass p-4">
              <p className="text-xs text-soft">{name}</p>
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
