import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_ORIGIN, errorMessage, get, post } from '../../services/api';
import { Alert, Avatar } from '../ui';
import { Countdown, Guest, ICONS, Icon, StatusPill, range, useAttendee, useLeaveOnExit, usePoll, when } from './shared';

interface StageCard { _id: string; title: string; description: string; startTime: string; endTime: string; status: 'upcoming' | 'live' | 'completed'; moderatorName: string; speaker: Guest | null; hasStream: boolean; recordingUrl?: string; hasRecording?: boolean }
interface Stage { live: StageCard | null; upcoming: StageCard[]; completed: StageCard[]; announcements: { _id: string; text: string; createdAt: string }[]; viewers: number; signedIn: boolean }
interface Question { _id: string; text: string; status: string; createdAt: string }

export const NOT_LIVE = 'The Main AI Stage is not live yet. Stay tuned for an inspiring conversation with global AI leaders.';

function Speaker({ s }: { s: Guest }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={s.name} image={s.image} className="h-14 w-14 shrink-0 rounded-full !text-lg" />
      <div className="min-w-0">
        <p className="truncate font-semibold text-white">{s.name}</p>
        <p className="text-sm text-soft">{s.designation}</p>
        <p className="text-sm text-neon">{s.organization}</p>
      </div>
    </div>
  );
}

/** The broadcast. Attendees are in audience mode: they watch and listen, they do not publish audio or video. */
function Player({ live, attendee }: { live: StageCard; attendee: NonNullable<ReturnType<typeof useAttendee>> }) {
  const [url, setUrl] = useState('');
  const [viewers, setViewers] = useState(0);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);

  // Entering also acts as the heartbeat that keeps the viewer count live.
  usePoll(async () => {
    try {
      const r = await post<{ streamUrl: string; viewers: number }>('/virtual/stage/enter', undefined, { headers: attendee.headers });
      setUrl(r.streamUrl);
      setViewers(r.viewers);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, 20_000, [live._id]);
  // Leaving the stage (another tab, a room, or closing the page) stops the audio and the count.
  useLeaveOnExit('stage', () => { fetch(`${API_ORIGIN}/api/virtual/stage/leave`, { method: 'POST', headers: attendee.headers, keepalive: true }).catch(() => undefined); });

  const full = () => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.());
  return (
    <div>
      <div ref={box} className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black">
        {url ? (
          <iframe title={live.title} src={url} className="absolute inset-0 h-full w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-soft">
            {error || (live.hasStream ? 'Connecting to the stage…' : 'The organisers have not added the stream address for this session yet.')}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-soft">
        <span className="inline-flex items-center gap-2"><Icon d={ICONS.mic} className="h-4 w-4 text-neon" /> Audience mode: your microphone and camera are off</span>
        <span className="flex items-center gap-3">
          <span aria-live="polite"><Icon d={ICONS.users} className="mr-1 inline h-4 w-4" />{viewers} watching</span>
          <button type="button" className="btn-sm" onClick={full}><Icon d={ICONS.expand} className="mr-1.5 h-3.5 w-3.5" />Fullscreen</button>
        </span>
      </div>
    </div>
  );
}

function Questions({ attendee }: { attendee: NonNullable<ReturnType<typeof useAttendee>> }) {
  const [list, setList] = useState<Question[]>([]);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => get<Question[]>('/virtual/stage/questions', { headers: attendee.headers }).then(setList, () => undefined);
  usePoll(load, 15_000);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/virtual/stage/questions', { text }, { headers: attendee.headers });
      setText('');
      setMsg({ tone: 'success', text: 'Question sent to the moderators.' });
      await load();
    } catch (err) {
      setMsg({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="glass p-5">
      <h3 className="font-display text-lg font-semibold">Ask a question</h3>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block"><span className="label">Your question for the speakers</span>
          <textarea className="input !min-h-[84px]" rows={3} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} required minLength={3} />
        </label>
        <button className="btn-primary !min-h-[42px]" disabled={busy || text.trim().length < 3}>{busy ? 'Sending…' : 'Submit question'}</button>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </form>
      {list.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-white/10 pt-3 text-sm">
          {list.slice(0, 5).map((q) => (
            <li key={q._id} className="flex items-start justify-between gap-3"><span>{q.text}</span><StatusPill value={q.status === 'new' ? 'upcoming' : 'completed'} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function MainStage() {
  const attendee = useAttendee();
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState('');
  usePoll(() => get<Stage>('/virtual/stage', attendee ? { headers: attendee.headers } : {}).then((s) => { setStage(s); setError(''); }, (e) => setError(errorMessage(e))), 8_000, [attendee?.id]);

  if (!stage) return error ? <Alert>{error}</Alert> : <p role="status" className="py-16 text-center text-soft">Loading the stage…</p>;
  const { live } = stage;
  const next = stage.upcoming[0];

  return (
    <div className="space-y-6">
      {stage.announcements.length > 0 && (
        <div role="region" aria-label="Announcements" className="rounded-2xl border border-neon/30 bg-neon/5 p-4 text-sm">
          {stage.announcements.slice(0, 3).map((a) => <p key={a._id} className="py-0.5"><span className="mr-2 font-semibold text-neon">Announcement</span>{a.text}</p>)}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div>
          {live ? (
            attendee ? <Player live={live} attendee={attendee} /> : (
              <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-navy/60 p-6 text-center">
                <Icon d={ICONS.lock} className="h-8 w-8 text-neon" />
                <p className="font-semibold">The stage is live. Log in with your registration to watch.</p>
                <div className="flex flex-wrap justify-center gap-3"><Link to="/login" className="btn-ghost">Log in</Link><Link to="/register" className="btn-primary">Book Your Seat</Link></div>
              </div>
            )
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center gap-4 rounded-2xl border border-white/10 bg-gradient-to-br from-purple2/15 to-electric/10 p-6 text-center">
              <p className="max-w-lg text-lg text-ice">{NOT_LIVE}</p>
              {next && <p className="text-sm text-soft">Next: <span className="text-white">{next.title}</span> in <Countdown to={next.startTime} className="text-neon" /></p>}
            </div>
          )}
        </div>

        <div className="glass space-y-4 p-5">
          {live || next ? (() => {
            const s = (live ?? next)!;
            return (
              <>
                <StatusPill value={s.status} />
                <h2 className="font-display text-2xl font-semibold leading-tight">{s.title}</h2>
                <p className="text-sm text-soft">{range(s.startTime, s.endTime)}</p>
                {!live && <p className="text-sm">Starts in <Countdown to={s.startTime} className="text-neon" /></p>}
                {s.speaker && <Speaker s={s.speaker} />}
                {s.moderatorName && <p className="text-sm text-soft">Moderator: <span className="text-white">{s.moderatorName}</span></p>}
                {s.description && <p className="whitespace-pre-line text-sm leading-relaxed text-ice/90">{s.description}</p>}
              </>
            );
          })() : <p className="text-soft">No sessions have been scheduled on the main stage yet.</p>}
        </div>
      </div>

      {live && attendee && <Questions attendee={attendee} />}

      <section aria-labelledby="stage-schedule">
        <h2 id="stage-schedule" className="mb-3 font-display text-xl font-semibold">Upcoming on the Main Stage</h2>
        {stage.upcoming.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {stage.upcoming.map((s) => (
              <li key={s._id} className="glass flex items-start gap-3 p-4">
                {s.speaker && <Avatar name={s.speaker.name} image={s.speaker.image} className="h-11 w-11 shrink-0 rounded-full !text-sm" />}
                <div className="min-w-0 flex-1"><p className="font-semibold">{s.title}</p><p className="text-sm text-soft">{when(s.startTime)}{s.speaker && ` · ${s.speaker.name}`}</p></div>
                <StatusPill value="upcoming" />
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-soft">Nothing else is scheduled yet.</p>}
      </section>

      {stage.completed.length > 0 && (
        <section aria-labelledby="stage-past">
          <h2 id="stage-past" className="mb-3 font-display text-xl font-semibold">Completed sessions</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {stage.completed.map((s) => (
              <li key={s._id} className="glass flex items-center justify-between gap-3 p-4">
                <div className="min-w-0"><p className="font-semibold">{s.title}</p><p className="text-sm text-soft">{when(s.startTime)}</p></div>
                {s.recordingUrl ? <a className="btn-sm shrink-0" href={s.recordingUrl} target="_blank" rel="noopener noreferrer">Watch recording</a>
                  : s.hasRecording ? <Link className="btn-sm shrink-0" to="/login">Log in for recording</Link> : <StatusPill value="completed" />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

