import { BASE } from '../../services/base';
import { FormEvent, useEffect, useState } from 'react';
import { Alert } from '../ui';
import { api, errorMessage } from '../../services/api';
import type { Booking } from '../../types';

const LABEL: Record<string, string> = { free: 'Free Entry', 'main-stage': 'Main Stage', exhibitor: 'Startup Exhibitor', platinum: 'Premium Platinum', diamond: 'Diamond Partner' };
const STATUS: Record<string, string> = { active: 'border-emerald-300 bg-emerald-50 text-emerald-800', suspended: 'border-amber-300 bg-amber-50 text-amber-800', revoked: 'border-red-200 bg-red-50 text-red-700' };

/**
 * The ticket's own ID and a signed QR code, shown beside the digital ticket. The code carries no personal details, and on its own it opens nothing:
 * the server always checks who is signed in, that the ticket is theirs and active, and whether the event is open to them.
 */
export default function EntryPass({ booking, token, onResend }: { booking: Booking; token: string; onResend?: () => void }) {
  const pass = booking.ticketPass;
  const [qr, setQr] = useState('');
  const [qrFailed, setQrFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!pass?.qr) return;
    let live = true;
    // The library is loaded only here, so it never slows down the rest of the site. It is a CommonJS package, so its functions may sit under `default`.
    import('qrcode')
      .then((m: any) => (m.default ?? m).toDataURL(`${window.location.origin}${BASE}/scan?t=${encodeURIComponent(pass.qr)}`, { margin: 1, width: 240, errorCorrectionLevel: 'M', color: { dark: '#16325C', light: '#FFFFFF' } }))
      .then((u: string) => live && setQr(u), () => live && setQrFailed(true));
    return () => { live = false; };
  }, [pass?.qr]);
  if (!pass) return null;
  const headers = { 'X-Registration-Id': booking.registrationId, 'X-Access-Token': token };

  async function check(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      await api.post('/tickets/check', { code }, { headers });
      setResult({ ok: true, text: 'This ticket belongs to you.' });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    try { await api.post(`/registrations/${booking.registrationId}/verify-email/send`, {}, { headers }); setSent(true); onResend?.(); } catch { setSent(false); }
  }

  return (
    <section aria-labelledby="entry-pass" className="rounded-2xl border border-line/70 bg-slate2 p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="mx-auto shrink-0 rounded-2xl border border-line/70 bg-white p-2 shadow-[var(--shadow-soft)] sm:mx-0">
          {qr ? <img src={qr} alt="Your ticket QR code" width={168} height={168} className="h-40 w-40 sm:h-44 sm:w-44" />
            : qrFailed ? <div className="flex h-40 w-40 items-center justify-center p-3 text-center text-xs text-soft sm:h-44 sm:w-44">The QR code could not be drawn. Your ticket ID still works.</div>
            : <div className="h-40 w-40 animate-pulse rounded-lg bg-ice/[0.05] sm:h-44 sm:w-44" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
          <h2 id="entry-pass" className="font-display text-xl font-semibold">Your entry pass</h2>
          <p className="break-all font-mono text-lg font-bold tracking-wider text-ice">{pass.id}</p>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <span className="rounded-full border border-line bg-navy/40 px-3 py-0.5 text-xs font-semibold">{LABEL[pass.category] ?? pass.category}</span>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold capitalize ${STATUS[pass.status] ?? STATUS.active}`}>{pass.status}</span>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${booking.emailVerified ? STATUS.active : STATUS.suspended}`}>{booking.emailVerified ? 'Email verified' : 'Email not verified'}</span>
          </div>
          <p className="text-xs text-soft">This pass is linked to your account and cannot be transferred. Anyone who scans the QR code sees your name and an invitation to book their own seat; it does not let them in.</p>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <button type="button" className="btn-sm" onClick={() => { navigator.clipboard?.writeText(pass.id).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => undefined); }}>{copied ? 'Copied' : 'Copy ticket ID'}</button>
            {!booking.emailVerified && <button type="button" className="btn-sm" onClick={resend} disabled={sent}>{sent ? 'Email sent' : 'Send verification email'}</button>}
          </div>
        </div>
      </div>
      <form onSubmit={check} className="mt-5 border-t border-line/60 pt-4">
        <label className="label" htmlFor="check-ticket">Check a ticket ID or QR code</label>
        <div className="flex gap-2">
          <input id="check-ticket" className="input" placeholder="BYD27-…" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-ghost shrink-0" disabled={busy || code.trim().length < 8}>{busy ? 'Checking…' : 'Check'}</button>
        </div>
        {result && <div className="mt-2"><Alert tone={result.ok ? 'success' : undefined}>{result.text}</Alert></div>}
      </form>
    </section>
  );
}
