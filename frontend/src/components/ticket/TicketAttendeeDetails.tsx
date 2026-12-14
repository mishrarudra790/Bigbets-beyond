import { ReactNode } from 'react';
import TicketBarcode from './TicketBarcode';
import { ICONS, TicketData } from './ticketFiles';

const Svg = ({ d, className = 'h-[18px] w-[18px]' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={d} /></svg>
);

function Row({ icon, label, children, ok }: { icon: string; label: string; children: ReactNode; ok?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-neon/[0.08] ${ok ? 'border-emerald-400/50 text-emerald-400' : 'border-neon/40 text-neon'}`}><Svg d={icon} /></span>
      <div className="min-w-0">
        <dt className="text-[10px] font-semibold uppercase tracking-[0.18em] text-soft">{label}</dt>
        <dd className={`mt-0.5 break-words text-[15px] font-semibold leading-snug ${ok ? 'text-emerald-400' : 'text-ice'}`}>{children}</dd>
      </div>
    </div>
  );
}

export default function TicketAttendeeDetails({ data }: { data: TicketData }) {
  return (
    <aside className="ticket-stub px-6 pb-6 pt-8 sm:px-9 lg:px-7 lg:pt-8" aria-label="Admission pass">
      <h3 className="bg-gradient-to-r from-[#9B5CFF] via-[#3A8DFF] to-neon bg-clip-text font-display text-3xl font-bold tracking-[0.18em] text-transparent">ADMIT ONE</h3>
      <dl className="mt-5 space-y-4 border-t border-white/10 pt-5">
        <Row icon={ICONS.user} label="Attendee Name">{data.name}</Row>
        <Row icon={ICONS.ticket} label="Ticket Type">{data.ticketType}</Row>
        <Row icon={ICONS.calendar} label="Event Date">{data.dateLabel}</Row>
        <Row icon={ICONS.shield} label="Registration Status" ok>
          <span className="inline-flex items-center gap-1.5">{data.status}<Svg d={ICONS.check} className="h-4 w-4" /></span>
        </Row>
        <Row icon={ICONS.id} label="Registration ID">{data.registrationId}</Row>
      </dl>
      <div className="mt-6"><TicketBarcode value={data.registrationId} /></div>
    </aside>
  );
}
