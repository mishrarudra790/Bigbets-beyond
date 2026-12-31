import { BASE } from '../../services/base';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get, tokenHeader } from '../../services/api';
import type { Booking } from '../../types';
import { day } from '../../utils/format';
import { Alert, Modal, Spinner } from '../ui';
import TicketCanvas, { Drawing, Op, drawTicket } from './ticketCanvas';
import { calendarFile, download, pdfFromCanvas, ticketFileName } from './ticketFiles';

export interface TicketView { width: number; height: number; ticketId: string; category: string; status: string; emailVerified: boolean; ops: Op[] | null }

interface Props { booking: Booking; token: string; start: string; end?: string; eventName: string; canJoin: boolean; joined: boolean; onJoin: () => void }

/** "My Ticket": the personal ticket, its downloads and whether it is currently valid. */
export default function MyTicket({ booking, token, start, end, eventName, canJoin, joined, onJoin }: Props) {
  const [ticket, setTicket] = useState<TicketView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    get<TicketView>(`/registrations/${booking.registrationId}/ticket`, tokenHeader(token)).then((t) => { setTicket(t); setError(''); }, (e) => setError(errorMessage(e)));
  }, [booking.registrationId, booking.fullName, booking.ticketStatus, booking.ticket, token]);

  if (error) return <Alert>{error}</Alert>;
  if (!ticket) return <Spinner />;
  const drawing: Drawing | null = ticket.ops ? { width: ticket.width, height: ticket.height, ops: ticket.ops } : null;
  const label = `${ticket.category} ticket of ${booking.fullName}, ID ${ticket.ticketId}`;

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
  const picture = async () => {
    const canvas = await drawTicket(drawing!);
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no file'))), 'image/png'));
  };
  const png = () => run('png', async () => { download(await picture(), ticketFileName(ticket.ticketId, 'png')); return 'Your ticket image has been downloaded.'; });
  const pdf = () => run('pdf', async () => { download(await pdfFromCanvas(await drawTicket(drawing!)), ticketFileName(ticket.ticketId, 'pdf')); return 'Your ticket PDF has been downloaded.'; });
  const calendar = () => run('calendar', async () => {
    download(calendarFile({ eventName, start, end, registrationId: booking.registrationId, origin: `${window.location.origin}${BASE}` }), 'BEYOND-Virtual-AI-Summit-2027.ics');
    return 'The calendar file has been downloaded. Open it to add the event.';
  });
  // Shares the ticket picture where the device can; its QR code only shows your name and an invitation.
  const share = () => run('share', async () => {
    const text = `I'm attending ${eventName} on ${day(start)}. Join me!`;
    const url = `${window.location.origin}${BASE}/`;
    const file = new File([await picture()], ticketFileName(ticket.ticketId, 'png'), { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: eventName, text: `${text} ${url}` }); return; }
    if (navigator.share) { await navigator.share({ title: eventName, text, url }); return; }
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'An invitation has been copied. Download the PNG to send your ticket picture.';
  });

  const valid = ticket.status === 'active';
  return (
    <section aria-labelledby="my-ticket" className="mx-auto w-full max-w-[1000px]">
      <h3 id="my-ticket" className="mb-3 text-center font-display text-xl font-semibold">My Ticket</h3>
      {drawing
        ? <button type="button" className="block w-full" onClick={() => setOpen(true)} aria-label="View ticket larger"><TicketCanvas drawing={drawing} label={label} /></button>
        : <Alert>Your ticket is {ticket.status}. Please contact the organisers.</Alert>}
      <p className="mt-3 flex flex-wrap justify-center gap-2 text-xs font-semibold">
        <span className={`rounded-full border px-3 py-1 ${valid ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{valid ? '✓ Ticket verified and active' : `Ticket ${ticket.status}`}</span>
        <span className={`rounded-full border px-3 py-1 ${ticket.emailVerified ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>{ticket.emailVerified ? 'Email verified' : 'Email not verified'}</span>
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {drawing && (
          <>
            <button type="button" className="btn-primary" onClick={() => setOpen(true)}>View Ticket</button>
            <button type="button" className="btn-primary" disabled={busy !== ''} onClick={png}>{busy === 'png' ? 'Preparing…' : 'Download PNG'}</button>
            <button type="button" className="btn-primary" disabled={busy !== ''} onClick={pdf}>{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button>
            <button type="button" className="btn-primary" disabled={busy !== ''} onClick={share}>Share Ticket</button>
          </>
        )}
        <button type="button" className="btn-primary" disabled={busy !== ''} onClick={calendar}>Add to Calendar</button>
        {canJoin && <Link className="btn-ghost" to="/#rooms">Visit Virtual Rooms</Link>}
        {canJoin && !joined && <button type="button" className="btn-primary" onClick={onJoin}>Join Room</button>}
      </div>
      <p role="status" aria-live="polite" className={`mt-3 min-h-[1.25rem] text-center text-sm ${note?.ok === false ? 'text-red-700' : 'text-emerald-700'}`}>{note?.text}</p>
      {open && drawing && (
        <Modal title="Your ticket" onClose={() => setOpen(false)}>
          <div className="overflow-x-auto"><div className="min-w-[700px]"><TicketCanvas drawing={drawing} label={label} /></div></div>
          <p className="mt-2 text-xs text-soft sm:hidden">Swipe sideways to see the whole ticket.</p>
        </Modal>
      )}
    </section>
  );
}
