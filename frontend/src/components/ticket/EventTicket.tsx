import { motion, useReducedMotion } from 'framer-motion';
import TicketAttendeeDetails from './TicketAttendeeDetails';
import TicketBranding from './TicketBranding';
import type { TicketData } from './ticketFiles';

/** The digital admission ticket: event branding on the left (70%), the attendee's own pass on the right (30%). */
export default function EventTicket({ data }: { data: TicketData }) {
  const still = useReducedMotion();
  return (
    <motion.section
      aria-label="Your event ticket"
      className="ticket mx-auto w-full max-w-[1000px]"
      initial={still ? false : { opacity: 0, y: 28, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      <TicketBranding eventName={data.eventName} tagline={data.tagline} dateLabel={data.dateLabel} />
      <TicketAttendeeDetails data={data} />
    </motion.section>
  );
}
