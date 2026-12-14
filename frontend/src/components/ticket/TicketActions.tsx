import { useState } from 'react';
import { Link } from 'react-router-dom';
import { calendarFile, download, ticketFileName, ticketPdf, ticketPng, TicketData } from './ticketFiles';

interface Props {
  data: TicketData;
  start: string;
  end?: string;
  /** Rooms are open to confirmed participants who have accepted the current policies. */
  canJoin: boolean;
  joined: boolean;
  onJoin: () => void;
}

/** Download, calendar, share, and the existing room links. */
export default function TicketActions({ data, start, end, canJoin, joined, onJoin }: Props) {
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(kind: string, job: () => Promise<string | void>) {
    setBusy(kind);
    setNote(null);
    try {
      const text = await job();
      if (text) setNote({ ok: true, text });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote({ ok: false, text: 'That did not work. Please try again.' });
    } finally {
      setBusy('');
    }
  }

  const png = () => run('png', async () => { download(await ticketPng(data), ticketFileName(data.registrationId, 'png')); return 'Your ticket image has been downloaded.'; });
  const pdf = () => run('pdf', async () => { download(await ticketPdf(data), ticketFileName(data.registrationId, 'pdf')); return 'Your ticket PDF has been downloaded.'; });
  const calendar = () => run('calendar', async () => {
    download(calendarFile({ eventName: data.eventName, start, end, registrationId: data.registrationId, origin: window.location.origin }), 'BEYOND-Virtual-AI-Summit-2027.ics');
    return 'The calendar file has been downloaded. Open it to add the event.';
  });
  // The shared message holds the event only. It never contains your name, registration ID or booking link.
  const share = () => run('share', async () => {
    const text = `I'm attending ${data.eventName} on ${data.dateLabel}. Join me!`;
    const url = `${window.location.origin}/`;
    if (navigator.share) { await navigator.share({ title: data.eventName, text, url }); return; }
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'The invitation has been copied. Your personal details are not included.';
  });

  return (
    <div className="mx-auto mt-6 w-full max-w-[1000px]">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button type="button" className="btn-primary" disabled={busy !== ''} onClick={png}>{busy === 'png' ? 'Preparing…' : 'Download Ticket (PNG)'}</button>
        <button type="button" className="btn-primary" disabled={busy !== ''} onClick={pdf}>{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button>
        <button type="button" className="btn-primary" disabled={busy !== ''} onClick={calendar}>Add to Calendar</button>
        <button type="button" className="btn-primary" disabled={busy !== ''} onClick={share}>Share Ticket</button>
        {canJoin && <Link className="btn-ghost" to="/#rooms">Visit Virtual Rooms</Link>}
        {canJoin && !joined && <button type="button" className="btn-primary" onClick={onJoin}>Join Room</button>}
      </div>
      <p role="status" aria-live="polite" className={`mt-3 min-h-[1.25rem] text-center text-sm ${note?.ok === false ? 'text-red-300' : 'text-emerald-300'}`}>{note?.text}</p>
    </div>
  );
}
