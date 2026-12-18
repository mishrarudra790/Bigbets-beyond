import { now, shortDay, timeRange, viewZone, zoneName } from '../../utils/format';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useParticipant } from '../../context/ParticipantContext';
import { savedBookings } from '../../services/api';

export interface Guest { _id: string; name: string; designation: string; organization: string; country?: string; image: string; biography: string }
export interface RoomCard {
  _id: string; category: 'qa' | 'expert' | 'startup'; tableNumber: string; name: string; topic: string; description: string; guest: Guest | null; moderatorName: string;
  startTime: string; endTime: string; capacity: number; participantCount: number; available: number;
  state: 'upcoming' | 'open' | 'live' | 'full' | 'closed' | 'completed'; paused: boolean; accessType: 'open' | 'approval'; waitlistEnabled: boolean; chatEnabled: boolean;
  me: 'none' | 'joined' | 'pending' | 'approved' | 'rejected' | 'waitlisted';
  micEnabled?: boolean; cameraEnabled?: boolean;
}

export interface Attendee { id: string; name: string; headers: Record<string, string> }
/** Set by the section access gate: who the server says may take part here (may be a visitor or invitee). */
export const AccessContext = createContext<Attendee | null | undefined>(undefined);

/** Credentials the server re-checks on every call. Null means the visitor cannot take part. */
export function useAttendee(): Attendee | null {
  const { participant } = useParticipant();
  const gated = useContext(AccessContext);
  const own = useMemo(() => {
    const token = participant.status === 'approved' ? savedBookings()[participant.id] : '';
    return token ? { id: participant.id, name: participant.name, headers: { 'X-Registration-Id': participant.id, 'X-Access-Token': token } } : null;
  }, [participant.status, participant.id, participant.name]);
  return gated === undefined ? own : gated;
}

/**
 * Where a visitor who cannot join should be sent. Rooms are view-only until a seat is booked (and paid, for a paid ticket).
 * Someone with a saved but unconfirmed booking is taken to that booking instead of the registration form.
 */
export function useJoinGate() {
  const { participant } = useParticipant();
  const saved = Object.keys(savedBookings());
  if (participant.status !== 'approved' && participant.status !== 'checking' && saved.length) {
    return { to: `/booking/${saved[saved.length - 1]}`, label: 'Complete your booking to join', pending: true };
  }
  return { to: '/register', label: 'Book your seat to join', pending: false };
}

/** Runs `fn` now and then every `ms` while the tab is visible. Updates arrive without a page refresh. */
export function usePoll(fn: () => unknown, ms: number, deps: unknown[] = []) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let stopped = false;
    const run = () => { if (!stopped && document.visibilityState !== 'hidden') ref.current(); };
    run();
    const id = window.setInterval(run, ms);
    document.addEventListener('visibilitychange', run);
    return () => { stopped = true; window.clearInterval(id); document.removeEventListener('visibilitychange', run); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, ...deps]);
}

/** Shown in the attendee's own (or chosen) timezone, with the zone named. Components using these call useZone(). */
export const when = (iso: string) => `${new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: viewZone() }).format(new Date(iso))} ${zoneName(iso)}`;
export const range = (a: string, b: string) => `${shortDay(a)}, ${timeRange(a, b)}`;

const PILL: Record<string, string> = {
  live: 'border-red-400/50 bg-red-500/15 text-red-700', open: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700',
  upcoming: 'border-violet-400/40 bg-violet-500/10 text-violet-200', full: 'border-amber-400/40 bg-amber-500/10 text-amber-700',
  closed: 'border-line/80 bg-ice/[0.04] text-soft', completed: 'border-line/80 bg-ice/[0.04] text-soft', draft: 'border-line/80 bg-ice/[0.04] text-soft',
};
export const StatusPill = ({ value }: { value: string }) => (
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${PILL[value] ?? PILL.closed}`}>
    {value === 'live' && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />}
    {value}
  </span>
);

export function Countdown({ to, className = '' }: { to: string; className?: string }) {
  const [current, setCurrent] = useState(now);
  useEffect(() => { const id = window.setInterval(() => setCurrent(now()), 1000); return () => window.clearInterval(id); }, []);
  const s = Math.max(0, Math.floor((new Date(to).getTime() - current) / 1000));
  const parts = [[Math.floor(s / 86400), 'd'], [Math.floor(s / 3600) % 24, 'h'], [Math.floor(s / 60) % 60, 'm'], [s % 60, 's']] as const;
  return (
    <span className={`font-display tabular-nums ${className}`} role="timer" aria-label={`Starts in ${parts.map(([n, u]) => `${n}${u}`).join(' ')}`}>
      {parts.filter(([n], i) => i > 0 || n > 0).map(([n, u]) => `${String(n).padStart(u === 'd' ? 1 : 2, '0')}${u}`).join(' ')}
    </span>
  );
}

export const Icon = ({ d, className = 'h-4 w-4' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d={d} />
  </svg>
);
export const ICONS = {
  hand: 'M8 12V6a1.5 1.5 0 0 1 3 0v5m0-6.5a1.5 1.5 0 0 1 3 0V11m0-4a1.5 1.5 0 0 1 3 0v6.5a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7L4 14.5a1.5 1.5 0 0 1 2.5-1.6L8 15',
  leave: 'M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  linkedin: 'M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.5h4V21H3V9.5Zm6.5 0h3.8v1.6h.1c.5-.9 1.8-1.9 3.7-1.9 4 0 4.7 2.6 4.7 6V21h-4v-5.1c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7V21h-4V9.5Z',
  users: 'M16 19c0-2.8-2.2-5-5-5s-5 2.2-5 5M11 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19c0-2-1.2-3.700-3-4.500M16.500 4.300a3.500 3.500 0 0 1 0 6.400',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3ZM6 11a6 6 0 0 0 12 0M12 17v3',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z',
  search: 'm21 21-4.500-4.500M10.500 18a7.500 7.500 0 1 1 0-15 7.500 7.500 0 0 1 0 15Z',
};

const timers = new Map<string, number>();
/** Runs a "leave" shortly after unmount, unless the same screen mounts again at once (React StrictMode, quick tab switches). */
export function useLeaveOnExit(key: string, leave: () => unknown, active = true) {
  useEffect(() => {
    if (!active) return;
    window.clearTimeout(timers.get(key));
    timers.delete(key);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      timers.set(key, window.setTimeout(() => { timers.delete(key); leave(); }, 400));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active]);
}
