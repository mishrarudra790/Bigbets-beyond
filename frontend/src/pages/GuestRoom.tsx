import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon, ICONS, StatusPill, range, usePoll } from '../components/virtual/shared';
import { Alert } from '../components/ui';
import { errorMessage, get } from '../services/api';

interface GuestView {
  guest: { name: string; designation: string; organization: string };
  room: { name: string; tableNumber: string; category: 'qa' | 'expert' | 'startup'; topic: string; description: string; startTime: string; endTime: string; capacity: number; participantCount: number; state: string; accessType: string; moderatorName: string };
  open: boolean; meeting: { provider: 'jitsi' | 'external'; url: string; embed: boolean } | null; providerConfigured: boolean;
}
const ist = (iso: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) + ' IST';

/** Where an assigned guest lands from the link in their invitation email. The key in the link is the only credential. */
export default function GuestRoom() {
  const { id } = useParams();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  const [data, setData] = useState<GuestView | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { document.title = 'Host your room · BEYOND Virtual AI Summit 2027'; }, []);
  // The key lives in the address after "#", which browsers never send to servers; keep it out of the history entry too.
  useEffect(() => { if (token) window.history.replaceState(null, '', window.location.pathname); }, [token]);

  usePoll(() => {
    if (!token) return setError('This link is incomplete. Open the link from your invitation email again.');
    get<GuestView>(`/virtual/guest-room/${id}`, { headers: { 'X-Guest-Token': token } }).then((d) => { setData(d); setError(''); }, (e) => setError(errorMessage(e)));
  }, 8_000, [id, token]);

  if (error && !data) return <div className="container-x py-16"><div className="mx-auto max-w-lg"><Alert>{error}</Alert><p className="mt-4 text-sm text-soft">Need help? <Link to="/#contact" className="text-neon underline">Contact the organisers</Link>.</p></div></div>;
  if (!data) return <p role="status" className="py-24 text-center text-soft">Opening your room…</p>;

  const { room, guest, meeting } = data;
  const closed = room.state === 'closed' || room.state === 'completed';
  return (
    <div className="container-x py-8 sm:py-10">
      <p className="eyebrow">Guest access</p>
      <h1 className="h-section !text-3xl sm:!text-4xl">Welcome, {guest.name}</h1>
      <p className="mt-2 max-w-2xl text-soft">You are the host of this room at BEYOND – Virtual AI Summit 2027. This page is personal to you: please do not share its link.</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section className="glass space-y-3 p-5" aria-label="Room details">
          <div className="flex items-center justify-between gap-2"><span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-neon">{room.tableNumber || 'Room'}</span><StatusPill value={room.state === 'draft' ? 'upcoming' : room.state} /></div>
          <h2 className="font-display text-2xl font-semibold leading-snug">{room.name}</h2>
          {room.topic && <p className="text-ice/90">{room.topic}</p>}
          {room.description && <p className="whitespace-pre-line text-sm text-soft">{room.description}</p>}
          <dl className="space-y-2 border-t border-white/10 pt-3 text-sm">
            <div><dt className="text-soft">Type</dt><dd>{room.category === 'qa' ? 'Live Expert Q&A' : room.category === 'startup' ? 'Startup Room' : 'Expert & Investor Interaction'}</dd></div>
            <div><dt className="text-soft">When (your time)</dt><dd>{range(room.startTime, room.endTime)}</dd></div>
            <div><dt className="text-soft">When (IST)</dt><dd>{ist(room.startTime)}</dd></div>
            <div><dt className="text-soft">Participants</dt><dd><Icon d={ICONS.users} className="mr-1 inline h-4 w-4" />{room.participantCount} of {room.capacity} · {room.accessType === 'approval' ? 'approval required' : 'open to registered attendees'}</dd></div>
            {room.moderatorName && <div><dt className="text-soft">Moderator</dt><dd>{room.moderatorName}</dd></div>}
          </dl>
        </section>

        <section aria-label="Join the room">
          {meeting?.embed ? (
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black">
              <iframe title={`${room.name} video room`} src={meeting.url} className="absolute inset-0 h-full w-full" allow="autoplay; fullscreen; display-capture; microphone; camera" allowFullScreen />
            </div>
          ) : meeting ? (
            <div className="glass flex flex-col items-center gap-4 p-8 text-center">
              <p>The room is open. It runs on an external meeting service and opens in a new tab.</p>
              <a className="btn-primary" href={meeting.url} target="_blank" rel="noopener noreferrer">Join the room as host</a>
            </div>
          ) : (
            <div className="glass p-8 text-center">
              {closed ? <p>This room has finished. Thank you for hosting.</p>
                : data.open && !data.providerConfigured ? <p>The room is open, but video has not been set up on the server yet. The organisers will contact you.</p>
                : <><p className="text-lg">{room.state === 'draft' ? 'This room has not been published yet.' : 'This room has not opened yet.'}</p><p className="mt-2 text-sm text-soft">Keep this page open. The join button appears here as soon as the organisers open the room.</p></>}
            </div>
          )}
          {error && <div className="mt-3"><Alert>{error}</Alert></div>}
        </section>
      </div>
    </div>
  );
}
