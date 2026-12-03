import type { Booking } from '../types';
import { day, label } from '../utils/format';

export default function Confirmation({ booking }: { booking: Booking }) {
  const heading = booking.confirmed
    ? 'Your seat is confirmed'
    : booking.registrationStatus === 'pending'
      ? 'Application received, awaiting approval'
      : `Registration ${label(booking.registrationStatus).toLowerCase()}`;
  const rows = [
    ['Registration ID', booking.registrationId],
    ['Participant', booking.fullName],
    ['Ticket', booking.ticket],
    ['Registration status', label(booking.registrationStatus)],
    ['Event date', day(booking.eventDate)],
    ...(booking.room ? [['Virtual room', booking.room.name]] : []),
  ];
  return (
    <div>
      <h2 className="mb-5 text-2xl font-semibold">{heading}</h2>
      <dl className="divide-y divide-white/10 rounded-xl border border-white/10">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-col justify-between gap-1 px-4 py-3 sm:flex-row sm:gap-4">
            <dt className="text-sm text-white/50">{k}</dt>
            <dd className="break-all text-sm font-medium sm:text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-soft">Updates are emailed to {booking.email}.</p>
    </div>
  );
}
