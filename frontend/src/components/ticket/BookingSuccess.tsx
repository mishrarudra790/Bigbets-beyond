import { motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { useEvent } from '../../context/EventContext';
import type { Booking } from '../../types';
import { day, label } from '../../utils/format';
import Confetti from './Confetti';
import EventTicket from './EventTicket';
import TicketActions from './TicketActions';
import type { TicketData } from './ticketFiles';

const KEY = 'summit.celebrated';
const FALLBACK_TAGLINE = 'Where AI Leaders, Innovators and the Future Connect.';

/** Confetti plays the first time a confirmed booking is shown on this device. */
function firstTime(id: string) {
  try {
    const seen: string[] = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (seen.includes(id)) return false;
    localStorage.setItem(KEY, JSON.stringify([...seen, id].slice(-50)));
    return true;
  } catch {
    return false;
  }
}

/** Shown only for a confirmed (approved) registration. The booking page decides who may see it. */
export default function BookingSuccess({ booking, canJoin, joined, onJoin }: { booking: Booking; canJoin: boolean; joined: boolean; onJoin: () => void }) {
  const { event } = useEvent();
  const still = useReducedMotion();
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (!still && firstTime(booking.registrationId)) setCelebrate(true);
  }, [still, booking.registrationId]);
  const done = useCallback(() => setCelebrate(false), []);

  const start = event?.startTime ?? booking.eventDate;
  const data: TicketData = {
    name: booking.fullName,
    ticketType: booking.ticket,
    status: label(booking.registrationStatus),
    registrationId: booking.registrationId,
    eventName: event?.name ?? booking.eventName,
    tagline: event?.tagline || FALLBACK_TAGLINE,
    dateLabel: day(start),
  };

  return (
    <div>
      {celebrate && <Confetti onDone={done} />}
      <div className="mx-auto mb-8 max-w-2xl text-center">
        <motion.span
          aria-hidden
          className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/60 bg-emerald-400/10 text-emerald-700 shadow-[0_8px_24px_-10px_rgba(16,185,129,0.5)]"
          initial={still ? false : { scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 14 }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
            <motion.path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} strokeDasharray={1} initial={still ? false : { strokeDashoffset: 1 }} animate={{ strokeDashoffset: 0 }} transition={{ delay: 0.25, duration: 0.5 }} />
          </svg>
        </motion.span>
        <h2 className="break-words text-3xl font-bold sm:text-4xl">Congratulations, <span className="text-gradient">{booking.fullName}</span>!</h2>
        <p className="mt-3 text-soft sm:text-lg">Your seat is officially confirmed. You&apos;re one step closer to the future of AI.</p>
        <p className="mt-2 text-sm text-soft/80">Updates are emailed to {booking.email}.</p>
      </div>
      <EventTicket data={data} />
      <TicketActions data={data} start={start} end={event?.endTime} canJoin={canJoin} joined={joined} onJoin={onJoin} />
    </div>
  );
}
