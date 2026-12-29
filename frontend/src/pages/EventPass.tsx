import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Alert, Fancy, Spinner } from '../components/ui';
import TimeZoneSelect from '../components/TimeZoneSelect';
import TicketCanvas, { Drawing, drawTicket } from '../components/ticket/ticketCanvas';
import { canvasToBlob, download, pdfFromCanvas, ticketFileName } from '../components/ticket/ticketFiles';
import { usePoll } from '../components/virtual/shared';
import { EventHidden, NoIndex, TempEvent } from '../context/SiteContext';
import { errorMessage, eventPass, get, keepEventPass, post, tokenHeader } from '../services/api';
import { day, time, timeRange, useZone, zoneName } from '../utils/format';

interface Mine { code: string; fullName: string; email: string; status: string; ticket: boolean; door: string; opensAt: string; event: TempEvent; drawing: Drawing | null }

async function save(drawing: Drawing, code: string, ext: 'png' | 'pdf') {
  const canvas = await drawTicket(drawing);
  download(ext === 'png' ? await canvasToBlob(canvas, 'image/png') : await pdfFromCanvas(canvas), ticketFileName(code, ext, 'Event'));
}

/** One person's registration for a temporary event. The meeting link is asked for only when they press Join, and the server decides. */
export default function EventPass() {
  const { slug = '', code = '' } = useParams();
  const { hash } = useLocation();
  const zone = useZone();
  const [token] = useState(() => {
    const fromLink = /^#token=([a-f0-9]{64})$/.exec(hash)?.[1];
    if (fromLink) { keepEventPass(slug, { code, token: fromLink }); window.history.replaceState(window.history.state, '', window.location.pathname); }
    const saved = eventPass(slug);
    return fromLink ?? (saved?.code === code ? saved.token : '');
  });
  const [data, setData] = useState<Mine | null>(null);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  usePoll(() => get<Mine>(`/events/${slug}/registrations/${code}`, tokenHeader(token)).then((d) => { setData(d); setProblem(''); }, (e) => setProblem(e?.response?.data?.error?.code ?? 'OFFLINE')), 30_000);

  if (problem === 'EVENT_HIDDEN') return <EventHidden />;
  if (!data) {
    if (!problem) return <Spinner />;
    return (
      <div className="container-x max-w-xl py-20"><NoIndex />
        <Alert>{problem === 'NOT_FOUND' ? 'This link is not complete or no longer valid. Open the personal link in your confirmation email.' : 'Your registration could not be loaded. Check your connection; we will try again.'}</Alert>
        <Link to="/" className="btn-ghost mt-6">Go home</Link>
      </div>
    );
  }

  async function join() {
    setBusy(true);
    setError('');
    try {
      const { url } = await post<{ url: string }>(`/events/${slug}/registrations/${code}/join`, {}, tokenHeader(token));
      window.location.assign(url);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  const e = data.event;
  const text: Record<string, string> = {
    soon: `You can join from ${day(data.opensAt, zone)}, ${time(data.opensAt, zone)} ${zoneName(data.opensAt, zone)}. The button appears here.`,
    ended: 'This event has ended. Thank you for taking part.',
    approval: 'The organisers are reviewing your registration. We will email you when it is approved.',
    cancelled: 'This registration was cancelled. Please contact the organisers if this is a mistake.',
    'not-set': 'The meeting link will be available here shortly. This page updates by itself.',
    private: 'The organisers will share the joining details with you directly.',
  };
  return (
    <div className="container-x max-w-2xl py-14 sm:py-20">
      <NoIndex />
      <p className="eyebrow">{data.status === 'confirmed' ? 'You are registered' : data.status === 'pending' ? 'Registration received' : 'Registration cancelled'}</p>
      <h1 className="h-section break-words"><Fancy text={e.title} /></h1>
      {data.drawing && (
        <section aria-label="Your ticket" className="mt-8">
          <TicketCanvas drawing={data.drawing} label={`Ticket of ${data.fullName}, ID ${data.code}`} />
          <div className="mt-4 grid gap-3 sm:flex">
            {(['png', 'pdf'] as const).map((ext) => (
              <button key={ext} type="button" className="btn-primary" onClick={() => save(data.drawing!, data.code, ext).catch(() => setError('The ticket could not be downloaded. Please try again.'))}>Download {ext.toUpperCase()}</button>
            ))}
          </div>
        </section>
      )}
      <div className="glass mt-8 p-6 sm:p-9">
        <dl className="grid gap-4 sm:grid-cols-2">
          {[['Name', data.fullName], ['Email', data.email], ['Date', day(e.startTime, zone)], ['Time', timeRange(e.startTime, e.endTime, zone)], ...(data.ticket ? [['Ticket number', data.code]] : [])].map(([k, v]) => (
            <div key={k} className="min-w-0"><dt className="text-sm text-soft">{k}</dt><dd className="break-words text-ice">{v}</dd></div>
          ))}
        </dl>
        <TimeZoneSelect className="mt-5" />
        <div className="mt-6 border-t border-line/60 pt-6">
          {data.door === 'open' ? <button type="button" className="btn-primary w-full sm:w-auto" disabled={busy} onClick={join}>{busy ? 'Opening…' : `Join${e.platform ? ` on ${e.platform}` : ' the event'}`}</button> : <p role="status" className="text-soft">{text[data.door]}</p>}
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        </div>
      </div>
      <p className="mt-4 text-sm text-soft">This page is personal to you. Please do not share its link.</p>
      <Link to="/" className="btn-ghost mt-6">Back to the event</Link>
    </div>
  );
}
