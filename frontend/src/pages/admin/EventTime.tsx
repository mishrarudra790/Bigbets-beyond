import { FormEvent, useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useEvent } from '../../context/EventContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import type { EventDetails, Session } from '../../types';
import { allZones, day, fromZoneInput, IST, timeRange, toZoneInput } from '../../utils/format';

/** Super Admin only: the start, end and primary time zone of the event, and the time of every session. */
export default function EventTimeAdmin() {
  const { user } = useAuth();
  const { event, reload } = useEvent();
  const sessions = useFetch<Session[]>('/agenda');
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can change the event date and time.</Alert>;
  if (!event) return <Spinner />;
  return (
    <>
      <PageHead title="Event Date & Time" />
      <p className="mb-5 max-w-3xl text-sm text-soft">Times are typed in the event time zone and stored in UTC. Visitors see them in their own time zone. Changes appear on the website without redeploying; pages already open update within a minute.</p>
      <EventForm key={`${event.startTime}${event.endTime}${event.timeZone}`} event={event} onSaved={async () => { reload(); await sessions.reload(); }} />
      <h2 className="mb-3 mt-8 font-semibold">Session times ({event.timeZone || IST})</h2>
      {sessions.error && <Alert>{sessions.error}</Alert>}
      {sessions.data?.length === 0 && <p className="text-sm text-soft">No sessions yet. Add them under Event &amp; Agenda.</p>}
      <div className="space-y-3">
        {sessions.data?.map((s) => <SessionRow key={`${s._id}${s.startTime}${s.endTime}${event.timeZone}`} session={s} zone={event.timeZone || IST} onSaved={sessions.refresh} />)}
      </div>
    </>
  );
}

function EventForm({ event, onSaved }: { event: EventDetails; onSaved: () => Promise<unknown> }) {
  const [zone, setZone] = useState(event.timeZone || IST);
  const [start, setStart] = useState(() => toZoneInput(event.startTime, event.timeZone || IST));
  const [end, setEnd] = useState(() => toZoneInput(event.endTime, event.timeZone || IST));
  const [moveSessions, setMoveSessions] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const startTime = fromZoneInput(start, zone);
  const endTime = fromZoneInput(end, zone);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!startTime || !endTime || endTime <= startTime) return setError('The end must be after the start.');
    setBusy(true);
    try {
      await api.put('/admin/event-time', { startTime, endTime, timeZone: zone, moveSessions });
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // The date and time are two boxes each, as asked: start date, start time, end date, end time.
  const part = (value: string, set: (v: string) => void, label: string) => (
    <div className="grid grid-cols-2 gap-3">
      <Field label={`${label} date`}><input type="date" required className="input" value={value.slice(0, 10)} onChange={(e) => set(`${e.target.value}T${value.slice(11)}`)} /></Field>
      <Field label={`${label} time`}><input type="time" required className="input" value={value.slice(11)} onChange={(e) => set(`${value.slice(0, 10)}T${e.target.value}`)} /></Field>
    </div>
  );

  return (
    <form onSubmit={submit} className="glass grid max-w-3xl gap-4 p-5">
      {part(start, setStart, 'Start')}
      {part(end, setEnd, 'End')}
      <Field label="Primary event time zone">
        <select className="input" value={zone} onChange={(e) => setZone(e.target.value)}>
          {[...new Set([zone, ...allZones()])].map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      </Field>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#00D9FF]" checked={moveSessions} onChange={(e) => setMoveSessions(e.target.checked)} />
        <span>If the start changes, move all agenda sessions by the same amount. Virtual rooms and main stage sessions are changed under Virtual Room Management.</span>
      </label>
      {startTime && endTime && endTime > startTime && (
        <p className="rounded-lg border border-neon/20 bg-neon/5 p-3 text-sm">In UTC: {day(startTime, 'UTC')}, {timeRange(startTime, endTime, 'UTC')}<br />In India: {day(startTime, IST)}, {timeRange(startTime, endTime, IST)}</p>
      )}
      {error && <Alert>{error}</Alert>}
      <button className="btn-primary justify-self-start" disabled={busy}>{busy ? 'Publishing…' : 'Save and publish'}</button>
    </form>
  );
}

function SessionRow({ session: s, zone, onSaved }: { session: Session; zone: string; onSaved: () => Promise<unknown> }) {
  const [start, setStart] = useState(() => toZoneInput(s.startTime, zone));
  const [end, setEnd] = useState(() => toZoneInput(s.endTime, zone));
  const [note, setNote] = useState('');

  async function save() {
    setNote('');
    try {
      await api.put(`/agenda/${s._id}`, {
        title: s.title, description: s.description, category: s.category, speakerId: s.speakerId?._id ?? '', roomId: s.roomId?._id ?? '',
        startTime: fromZoneInput(start, zone), endTime: fromZoneInput(end, zone),
      });
      await onSaved();
    } catch (err) {
      setNote(errorMessage(err));
    }
  }
  const unchanged = start === toZoneInput(s.startTime, zone) && end === toZoneInput(s.endTime, zone);

  return (
    <div className="glass grid gap-3 p-4 md:grid-cols-[1fr_13rem_13rem_auto] md:items-end">
      <p className="self-center font-medium">{s.title}<span className="block text-xs text-soft">{s.category}</span></p>
      <Field label="Starts"><input type="datetime-local" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label="Ends"><input type="datetime-local" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      <button type="button" className="btn-sm" disabled={unchanged || !start || !end} onClick={save}>Save time</button>
      {note && <p role="alert" className="text-sm text-red-300 md:col-span-4">{note}</p>}
    </div>
  );
}
