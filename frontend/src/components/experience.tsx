import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useParticipant } from '../context/ParticipantContext';
import { useFetch } from '../hooks/useFetch';
import { accessHeaders, errorMessage, post, savedBookings } from '../services/api';
import PasswordInput from './PasswordInput';
import { day, time, useZone, zoneName } from '../utils/format';
import { Alert, Field, Modal } from './ui';

export type AccessMode = 'public' | 'registered' | 'ticket' | 'invite';
export interface ExperienceCardData {
  key: string; title: string; description: string; buttonText: string; icon: string; image: string; access: AccessMode;
  state: 'upcoming' | 'live' | 'closed' | 'disabled'; opensAt: string | null; closesAt: string | null; order: number;
}
export interface Decision {
  allowed: boolean; reason: string; title: string; access: AccessMode; opensAt: string | null; url: string; identity: { id: string; name: string } | null;
}

export const ICON_PATHS: Record<string, string> = {
  screen: 'M4 5h16v11H4zM9 20h6M12 16v4M8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM15.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  question: 'M4 5h16v11H9l-5 4V5ZM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .7-1 1.2M12 14.5h0',
  star: 'm12 3 2.6 5.6 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6L3.4 9.3l6-.7L12 3Z',
  rocket: 'M5 15c-1 2-1 4-1 5 1 0 3 0 5-1M14 4c3-1 5-1 6-1 0 1 0 3-1 6l-6 6-5-5 6-6ZM9 15l-1-1M15 9h.01',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4c0 3 1.5 5 4 5M16 6h4c0 3-1.5 5-4 5M12 13v4M8 20h8M9 20l1-3h4l1 3',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3ZM6 11a6 6 0 0 0 12 0M12 17v3',
  users: 'M16 19c0-2.8-2.2-5-5-5s-5 2.2-5 5M11 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19c0-2-1.2-3.7-3-4.5M16.5 4.3a3.5 3.5 0 0 1 0 6.4',
};

const BADGES = {
  public: ['Free Access', 'border-emerald-400/40 bg-emerald-500/15 text-emerald-700'],
  ticket: ['Ticket Holders Only', 'border-yellow-400/50 bg-yellow-500/15 text-amber-800'],
  registered: ['Registered Users Only', 'border-blue-400/50 bg-blue-500/15 text-blue-700'],
  invite: ['Invite Only', 'border-purple-400/50 bg-purple-500/20 text-purple-700'],
  upcoming: ['Coming Soon', 'border-orange-400/50 bg-orange-500/15 text-orange-200'],
  closed: ['Closed', 'border-line/90 bg-ice/[0.07] text-soft'],
};

/** The badge follows the current settings: closed and coming soon come before the access rule. */
export function AccessBadge({ access, state }: { access: AccessMode; state: ExperienceCardData['state'] }) {
  const [text, style] = BADGES[state === 'upcoming' ? 'upcoming' : state === 'live' ? access : 'closed'];
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}>{text}</span>;
}

export const noticeTitle = (d: Decision) =>
  d.reason === 'upcoming' ? 'Coming Soon'
    : d.reason === 'closed' ? 'This session has ended.'
    : d.reason === 'disabled' || d.reason === 'hidden' ? 'Not available right now'
    : d.reason === 'invite' ? 'By invitation only'
    : d.reason === 'session' ? 'Already active on another device'
    : d.reason === 'suspended' ? 'Ticket unavailable'
    : d.reason === 'verify-email' ? 'Verify your email'
    : d.reason === 'consent' ? 'One more step'
    : d.reason === 'upgrade' ? 'Upgrade your pass'
    : d.allowed ? 'Link coming soon'
    : d.access === 'ticket' ? 'Unlock the BEYOND Experience' : 'Sign in to continue';

/** The ticket is in use on another device: the owner can end that session after entering their password again. */
function SessionNotice({ onDone }: { onDone?: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/event/session/takeover', { password }, { headers: accessHeaders() });
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4 text-left">
      <p className="text-soft">Your ticket is currently active on another device. Please end your previous session to continue.</p>
      <Field label="Enter your password to confirm it is you"><PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      {error && <Alert>{error}</Alert>}
      <button className="btn-primary w-full" disabled={busy || !password}>{busy ? 'Please wait…' : 'End previous session and continue'}</button>
      <p className="text-xs text-soft">The other device will be signed out of the event. Your ticket stays valid.</p>
    </form>
  );
}

function VerifyNotice() {
  const [state, setState] = useState<'idle' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  async function send() {
    try {
      const h = accessHeaders();
      await post(`/registrations/${h['X-Registration-Id']}/verify-email/send`, {}, { headers: h });
      setState('sent');
    } catch (err) {
      setError(errorMessage(err));
      setState('error');
    }
  }
  return (
    <div className="space-y-4 text-left">
      <p className="text-soft">Please verify your email address to continue. Open the link in the email we sent you, or ask for a new one.</p>
      {state === 'sent' && <Alert tone="success">A new verification email is on its way.</Alert>}
      {state === 'error' && <Alert>{error}</Alert>}
      <button type="button" className="btn-primary w-full" onClick={send}>Send verification email</button>
    </div>
  );
}

/** Upgrades are offered only while paid entry is open. */
function UpgradeNotice({ title }: { title: string }) {
  const { data } = useFetch<{ paymentsOpen: boolean }>('/passes');
  if (!data?.paymentsOpen) return <p className="text-soft">Your current pass does not include {title}.{data && ' Upgrades are closed at the moment.'}</p>;
  return <><p className="text-soft">Your current pass does not include {title}. See the passes you can upgrade to.</p><Link to="/register" className="btn-primary mt-5 w-full">Upgrade Your Pass</Link></>;
}

/** Why the visitor cannot enter, with the way forward. */
export function AccessNotice({ decision: d, sectionKey, onRetry }: { decision: Decision; sectionKey: string; onRetry?: () => void }) {
  useZone();
  const { participant } = useParticipant();
  const saved = Object.keys(savedBookings());
  const booking = saved.length ? `/booking/${saved[saved.length - 1]}` : '';
  const signIn = `/login?next=${encodeURIComponent(`/experience/${sectionKey}`)}`;

  if (d.reason === 'session') return <SessionNotice onDone={onRetry} />;
  if (d.reason === 'suspended') return <p className="text-soft">Your ticket has been suspended or revoked. Please contact the organisers.</p>;
  if (d.reason === 'verify-email') return <VerifyNotice />;
  if (d.reason === 'upcoming') {
    return <p className="text-soft">{d.opensAt ? <>{d.title} opens on <strong className="text-ice">{day(d.opensAt)}, {time(d.opensAt)} {zoneName(d.opensAt)}</strong>.</> : `${d.title} has not opened yet. The date will be announced soon.`}</p>;
  }
  if (d.reason === 'closed') return <p className="text-soft">{d.title} is now closed. Thank you for your interest.</p>;
  if (d.reason === 'disabled' || d.reason === 'hidden') return <p className="text-soft">This section is temporarily unavailable. Please check back later.</p>;
  if (d.allowed) return <p className="text-soft">The link for {d.title} has not been published yet. Please check back closer to the event.</p>;
  if (d.reason === 'consent') {
    return <><p className="text-soft">Please accept the current Terms &amp; Conditions and Privacy Policy on your booking page, then try again.</p>{booking && <Link to={booking} className="btn-primary mt-5 w-full">Open my booking</Link>}</>;
  }
  if (d.reason === 'upgrade') {
    return <UpgradeNotice title={d.title} />;
  }
  if (d.reason === 'invite') {
    return <><p className="text-soft">{d.title} is open to personally invited guests. If you were invited, open the link in your invitation, or sign in with the invited account.</p><Link to={signIn} className="btn-ghost mt-5 w-full">Sign In</Link></>;
  }
  const ticket = d.access === 'ticket';
  const unpaid = booking && participant.status !== 'approved';
  return (
    <>
      {ticket ? (
        <>
          <p className="text-soft">Get exclusive access to global leaders, live keynotes, expert interactions and meaningful conversations shaping the future of AI.</p>
          <p className="mt-3 text-soft">This experience is exclusively available to BEYOND event ticket holders.</p>
        </>
      ) : <p className="text-soft">{d.title} is available to registered attendees. Sign in, or create your account.</p>}
      <div className="mt-6 flex flex-col gap-3">
        <Link to={unpaid ? booking : '/register'} className="btn-primary w-full">{unpaid ? 'Complete Your Booking' : ticket ? 'Get Your Event Pass' : 'Register'}</Link>
        <Link to={signIn} className="btn-ghost w-full">{ticket ? 'Already Have a Ticket? Sign In' : 'Sign In'}</Link>
      </div>
    </>
  );
}

/** Asks the server, then either takes the visitor there or explains why not. */
export function useOpenSection() {
  const navigate = useNavigate();
  const [notice, setNotice] = useState<{ key: string; decision: Decision } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const open = useCallback(async (key: string, replace = false) => {
    setBusy(key);
    setError('');
    try {
      const decision = await post<Decision>(`/experience/${key}/open`);
      if (!decision.allowed || !decision.url) return setNotice({ key, decision });
      if (/^https:/i.test(decision.url)) window.location.assign(decision.url);
      else navigate(decision.url, { replace });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  }, [navigate]);
  const popup = notice && (
    <Modal title={noticeTitle(notice.decision)} onClose={() => setNotice(null)}>
      <AccessNotice decision={notice.decision} sectionKey={notice.key} onRetry={() => { setNotice(null); open(notice.key); }} />
    </Modal>
  );
  return { open, busy, error, notice, popup };
}
