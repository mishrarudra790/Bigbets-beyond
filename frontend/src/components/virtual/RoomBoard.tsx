import { useZone } from '../../utils/format';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get, post } from '../../services/api';
import { Alert, Avatar } from '../ui';
import { AdSlot } from '../ads/AdView';
import { ICONS, Icon, RoomCard, StatusPill, range, useAttendee, useJoinGate, usePoll } from './shared';

const COPY = {
  qa: { title: 'Live Expert Q&A', text: 'Small virtual tables, each hosted by an industry expert. Pick a guest, join the table and ask your questions face to face.', join: 'Join Room', empty: 'No Q&A tables have been published yet. Check back soon.' },
  startup: { title: 'Startup Rooms', text: 'Rooms for founders and early-stage startups. Pitch your idea, get feedback from experts and investors, and meet other founders.', join: 'Join Startup Room', empty: 'No startup rooms have been published yet. Check back soon.' },
  expert: { title: 'Expert & Investor Interactions', text: 'Exclusive small-group conversations with venture capitalists, founders, CEOs, CTOs and AI experts. Seats are limited.', join: 'Join Interaction', empty: 'No expert or investor rooms have been published yet. Check back soon.' },
};

type Action = { label: string; disabled?: boolean; kind?: 'primary' | 'ghost'; run?: 'join' | 'rejoin' };

function actionFor(r: RoomCard, signedIn: boolean, joinLabel: string): Action | 'login' {
  if (!signedIn) return 'login';
  if (r.me === 'joined') return { label: 'Rejoin room', run: 'rejoin', kind: 'primary' };
  if (r.state === 'closed' || r.state === 'completed') return { label: r.state === 'closed' ? 'Closed' : 'Completed', disabled: true };
  if (r.state === 'upcoming') return { label: 'Opens soon', disabled: true };
  if (r.me === 'rejected') return { label: 'Request declined', disabled: true };
  if (r.me === 'pending') return { label: 'Waiting for approval…', disabled: true };
  if (r.paused) return { label: 'Admissions paused', disabled: true };
  if (r.me === 'waitlisted') return r.available > 0 ? { label: 'A seat is free: join now', run: 'join', kind: 'primary' } : { label: 'On the waiting list', disabled: true };
  if (r.state === 'full') return r.waitlistEnabled ? { label: 'Join waiting list', run: 'join', kind: 'ghost' } : { label: 'Room full', disabled: true };
  return { label: r.accessType === 'approval' && r.me !== 'approved' ? 'Request to join' : joinLabel, run: 'join', kind: 'primary' };
}

function Card({ r, signedIn, joinLabel, onJoin, busy, error }: { r: RoomCard; signedIn: boolean; joinLabel: string; onJoin: (r: RoomCard) => void; busy: boolean; error: string }) {
  useZone();
  const [more, setMore] = useState(false);
  const a = actionFor(r, signedIn, joinLabel);
  const gate = useJoinGate();
  const used = Math.min(100, Math.round((r.participantCount / r.capacity) * 100));
  const bio = r.guest?.biography ?? '';
  return (
    <li className="glass flex flex-col p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] motion-reduce:hover:translate-y-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="rounded-full bg-ice/[0.04] px-2.5 py-0.5 text-xs font-semibold tracking-wide text-neon">{r.tableNumber || 'Table'}</span>
        <StatusPill value={r.state} />
      </div>
      <h3 className="font-display text-lg font-semibold leading-snug text-ice">{r.name}</h3>
      {r.topic && <p className="mt-1 text-sm text-ice/90">{r.topic}</p>}
      <AdSlot placement="small-room" targetId={r._id} className="mt-3" />

      {r.guest && (
        <div className="mt-4 flex items-center gap-3">
          <Avatar name={r.guest.name} image={r.guest.image} className="h-14 w-14 shrink-0 rounded-full !text-lg" />
          <div className="min-w-0"><p className="truncate font-semibold">{r.guest.name}</p><p className="text-sm text-soft">{r.guest.designation}</p><p className="text-sm text-neon">{r.guest.organization}</p></div>
        </div>
      )}
      {bio && (
        <p className={`mt-3 text-sm text-soft ${more ? '' : 'line-clamp-2'}`}>{bio}{' '}</p>
      )}
      {bio.length > 110 && <button type="button" className="mt-1 self-start text-xs text-neon underline" onClick={() => setMore((m) => !m)} aria-expanded={more}>{more ? 'Show less' : 'Read more'}</button>}
      {r.description && <p className="mt-3 text-sm text-soft">{r.description}</p>}

      <p className="mt-4 text-xs text-soft">{range(r.startTime, r.endTime)}</p>
      <div className="mt-3" aria-label={`${r.participantCount} of ${r.capacity} seats taken`}>
        <div className="mb-1 flex justify-between text-xs"><span><Icon d={ICONS.users} className="mr-1 inline h-3.5 w-3.5" />{r.participantCount} / {r.capacity} inside</span><span className={r.available ? 'text-emerald-700' : 'text-amber-700'}>{r.available} seats left</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-ice/[0.07]"><div className={`h-full rounded-full ${used >= 100 ? 'bg-amber-400' : 'bg-gradient-to-r from-purple2 to-neon'}`} style={{ width: `${used}%` }} /></div>
      </div>
      {r.accessType === 'approval' && <p className="mt-2 text-xs text-violet-700">Approval required to join</p>}

      <div className="mt-auto pt-4">
        {a === 'login' ? (
          <Link to={gate.to} className="btn-primary w-full">{gate.label}</Link>
        ) : (
          <button type="button" className={`${a.kind === 'primary' ? 'btn-primary' : 'btn-ghost'} w-full`} disabled={a.disabled || busy} onClick={() => onJoin(r)}>{busy ? 'Please wait…' : a.label}</button>
        )}
        {error && <div className="mt-2"><Alert>{error}</Alert></div>}
      </div>
    </li>
  );
}

export default function RoomBoard({ category, onEnter }: { category: 'qa' | 'expert' | 'startup'; onEnter: (id: string) => void }) {
  const attendee = useAttendee();
  const gate = useJoinGate();
  const copy = COPY[category];
  const [data, setData] = useState<{ rooms: RoomCard[]; signedIn: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const load = () => get<{ rooms: RoomCard[]; signedIn: boolean }>('/virtual/rooms', { headers: attendee?.headers, params: { category } }).then((d) => { setData(d); setError(''); }, (e) => setError(errorMessage(e)));
  usePoll(load, 6_000, [category, attendee?.id]);

  async function join(r: RoomCard) {
    if (!attendee) return;
    setBusy(r._id);
    setErrors((e) => ({ ...e, [r._id]: '' }));
    try {
      const res = await post<{ state: string }>(`/virtual/rooms/${r._id}/join`, undefined, { headers: attendee.headers });
      if (res.state === 'joined') onEnter(r._id);
      else await load();
    } catch (e) {
      setErrors((x) => ({ ...x, [r._id]: errorMessage(e) }));
      await load();
    } finally {
      setBusy('');
    }
  }

  return (
    <div>
      <header className="mb-6 max-w-2xl"><h2 className="h-section !text-3xl">{copy.title}</h2><p className="mt-2 text-soft">{copy.text}</p></header>
      {category === 'startup' && <AdSlot placement="startup-fair" className="mb-6" />}
      {category === 'expert' && <AdSlot placement="guest-rooms" className="mb-6" />}
      {!attendee && <div className="mb-6 rounded-2xl border border-line/60 bg-ice/[0.04] p-4 text-sm">You are viewing these rooms. <Link to={gate.to} className="text-neon underline">{gate.pending ? 'Complete your booking' : 'Book your seat'}</Link> to join a live conversation.{!gate.pending && <> Already booked? <Link to="/login" className="text-neon underline">Log in</Link>.</>}</div>}
      {error && <Alert>{error} <button className="ml-2 underline" onClick={load}>Retry</button></Alert>}
      {!data && !error && <p role="status" className="py-12 text-center text-soft">Loading rooms…</p>}
      {data && (data.rooms.length ? (
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {data.rooms.map((r) => <Card key={r._id} r={r} signedIn={Boolean(attendee)} joinLabel={copy.join} onJoin={join} busy={busy === r._id} error={errors[r._id] ?? ''} />)}
        </ul>
      ) : <p className="feature-card px-6 py-12 text-center text-soft">{copy.empty}</p>)}
    </div>
  );
}
