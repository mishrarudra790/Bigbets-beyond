import { useZone } from '../../utils/format';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { API_ORIGIN, errorMessage, get, post } from '../../services/api';
import { Alert, Avatar } from '../ui';
import { ICONS, Icon, RoomCard, StatusPill, range, useAttendee, useLeaveOnExit, usePoll } from './shared';

interface Msg { _id: string; name: string; text: string; createdAt: string; you: boolean }
interface Session {
  joined: boolean; reason?: string; room?: RoomCard & { micEnabled: boolean; cameraEnabled: boolean };
  me?: { handRaised: boolean }; participants?: { _id: string; name: string; handRaised: boolean; you: boolean }[];
  messages?: Msg[]; announcements?: { _id: string; text: string }[];
  meeting?: { provider: 'jitsi' | 'external'; url: string; embed: boolean } | null; providerConfigured?: boolean;
}

const REASONS: Record<string, string> = {
  closed: 'This room has been closed by the organisers.',
  removed: 'You were removed from this room by the organisers.',
  'not-joined': 'Your seat in this room has been released. Join again from the room list.',
};

/** Inside one small room. Leaving, switching tab or closing the page gives the seat back. */
export default function RoomSession({ roomId, onExit }: { roomId: string; onExit: (to: 'rooms' | 'stage') => void }) {
  useZone();
  const attendee = useAttendee();
  const [s, setS] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const since = useRef('');
  const logEnd = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);

  const headers = attendee?.headers;
  usePoll(async () => {
    if (!headers || leaving.current) return;
    try {
      const d = await get<Session & { serverTime?: string }>(`/virtual/rooms/${roomId}/session`, { headers, params: since.current ? { since: since.current } : {} });
      setS((old) => (old?.meeting && d.meeting && old.meeting.url === d.meeting.url ? { ...d, meeting: old.meeting } : d)); // keep the same iframe url so the call does not reload
      setError('');
      if (d.joined && d.messages) {
        setMessages((m) => {
          const seen = new Set(m.map((x) => x._id));
          const merged = [...m, ...d.messages!.filter((x) => !seen.has(x._id))];
          return merged.slice(-200);
        });
        const last = d.messages.at(-1)?.createdAt;
        if (last) since.current = last;
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }, 4_000, [roomId, headers]);

  useEffect(() => { logEnd.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  // Seat is released on every way out of this screen.
  useLeaveOnExit(`room:${roomId}`, () => { if (headers) fetch(`${API_ORIGIN}/api/virtual/rooms/${roomId}/leave`, { method: 'POST', headers, keepalive: true }).catch(() => undefined); }, Boolean(headers));

  async function leave(to: 'rooms' | 'stage') {
    leaving.current = true;
    if (headers) await post(`/virtual/rooms/${roomId}/leave`, undefined, { headers }).catch(() => undefined);
    onExit(to);
  }
  async function hand() {
    if (!headers) return;
    const r = await post<{ handRaised: boolean }>(`/virtual/rooms/${roomId}/hand`, undefined, { headers }).catch(() => null);
    if (r) setS((x) => (x ? { ...x, me: { handRaised: r.handRaised } } : x));
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!headers || !text.trim()) return;
    setSending(true);
    try {
      await post(`/virtual/rooms/${roomId}/messages`, { text }, { headers });
      setText('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  if (!attendee) return <Alert>Please log in to join a room.</Alert>;
  if (!s) return error ? <Alert>{error}</Alert> : <p role="status" className="py-16 text-center text-soft">Entering the room…</p>;
  if (!s.joined || !s.room) {
    return (
      <div className="glass mx-auto max-w-lg p-8 text-center">
        <p className="mb-5">{REASONS[s.reason ?? 'not-joined']}</p>
        <button className="btn-primary" onClick={() => leave('rooms')}>Back to the rooms</button>
      </div>
    );
  }
  const { room, meeting } = s;
  const allow = ['autoplay', 'fullscreen', 'display-capture', ...(room.micEnabled ? ['microphone'] : []), ...(room.cameraEnabled ? ['camera'] : [])].join('; ');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-neon">{room.tableNumber} · {room.category === 'qa' ? 'Live Expert Q&A' : room.category === 'startup' ? 'Startup Rooms' : 'Expert & Investor'}</p>
          <h2 className="font-display text-2xl font-semibold">{room.name}</h2>
          {room.topic && <p className="text-soft">{room.topic}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost !min-h-[40px]" aria-pressed={s.me?.handRaised} onClick={hand}><Icon d={ICONS.hand} className="mr-2 h-4 w-4" />{s.me?.handRaised ? 'Lower hand' : 'Raise hand'}</button>
          <button type="button" className="btn-ghost !min-h-[40px]" onClick={() => leave('stage')}>Return to Main AI Room</button>
          <button type="button" className="btn-primary !min-h-[40px] !bg-none !bg-red-600" onClick={() => leave('rooms')}><Icon d={ICONS.leave} className="mr-2 h-4 w-4" />Leave Room</button>
        </div>
      </div>

      {s.announcements?.map((a) => <div key={a._id} className="rounded-xl border border-neon/30 bg-neon/5 px-4 py-2 text-sm"><span className="mr-2 font-semibold text-neon">Announcement</span>{a.text}</div>)}
      {error && <Alert>{error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div>
          <div className="relative aspect-video overflow-hidden rounded-2xl border border-line/60 bg-black">
            {meeting?.embed ? (
              <iframe title={`${room.name} video room`} src={meeting.url} className="absolute inset-0 h-full w-full" allow={allow} allowFullScreen />
            ) : meeting ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
                <p className="text-soft">This room uses an external meeting service. It opens in a new tab; keep this page open to stay in the room.</p>
                <a className="btn-primary" href={meeting.url} target="_blank" rel="noopener noreferrer">Open the meeting</a>
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-soft">
                {s.providerConfigured === false
                  ? 'Video is not configured on this server yet. The organisers need to set JITSI_DOMAIN (see docs/VIRTUAL_ROOMS.md) or give this room an external meeting link.'
                  : 'The meeting link for this room has not been published yet.'}
              </div>
            )}
          </div>
          <p className="mt-2 text-xs text-soft">{range(room.startTime, room.endTime)} · Microphone {room.micEnabled ? 'allowed' : 'off'} · Camera {room.cameraEnabled ? 'allowed' : 'off'}. Everyone joins muted.</p>
        </div>

        <aside className="space-y-4">
          <section className="glass p-4" aria-label="Hosts">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-soft">Hosts</h3>
            {room.guest && (
              <div className="flex items-center gap-3">
                <Avatar name={room.guest.name} image={room.guest.image} className="h-11 w-11 shrink-0 rounded-full !text-sm" />
                <div className="min-w-0"><p className="truncate font-semibold">{room.guest.name} <span className="ml-1 rounded bg-neon/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-neon">Guest</span></p><p className="truncate text-xs text-soft">{room.guest.designation}, {room.guest.organization}</p></div>
              </div>
            )}
            {room.moderatorName && <p className="mt-2 text-sm">{room.moderatorName} <span className="ml-1 rounded bg-purple2/25 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-200">Moderator</span></p>}
          </section>

          <section className="glass p-4" aria-label="Participants">
            <h3 className="mb-3 flex items-center justify-between text-sm font-semibold uppercase tracking-wider text-soft"><span>Participants</span><StatusPill value={room.state} /></h3>
            <p className="mb-2 text-xs text-soft">{room.participantCount} of {room.capacity} seats taken</p>
            <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
              {s.participants?.map((p) => <li key={p._id} className="flex items-center justify-between gap-2"><span className="truncate">{p.name}{p.you && <span className="text-soft"> (you)</span>}</span>{p.handRaised && <span title="Hand raised" className="text-amber-700"><Icon d={ICONS.hand} /></span>}</li>)}
            </ul>
          </section>

          {room.chatEnabled ? (
            <section className="glass flex h-72 flex-col p-4" aria-label="Room chat">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Room chat</h3>
              <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-sm" role="log" aria-live="polite">
                {messages.length === 0 && <p className="text-soft">No messages yet. Say hello.</p>}
                {messages.map((m) => <p key={m._id} className={m.you ? 'text-right' : ''}><span className="block text-[11px] text-soft">{m.you ? 'You' : m.name}</span><span className={`inline-block max-w-[90%] break-words rounded-xl px-3 py-1.5 ${m.you ? 'bg-electric/30' : 'bg-ice/[0.07]'}`}>{m.text}</span></p>)}
                <div ref={logEnd} />
              </div>
              <form onSubmit={send} className="mt-2 flex gap-2">
                <input className="input !min-h-[40px]" aria-label="Message" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Type a message" />
                <button className="btn-primary !min-h-[40px] !px-3" disabled={sending || !text.trim()} aria-label="Send message"><Icon d={ICONS.send} /></button>
              </form>
            </section>
          ) : <p className="text-xs text-soft">Chat is turned off in this room.</p>}
        </aside>
      </div>
    </div>
  );
}
