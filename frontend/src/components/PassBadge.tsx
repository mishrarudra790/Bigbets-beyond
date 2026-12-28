import { useEvent } from '../context/EventContext';
import { shortDay, time, useZone, zoneName } from '../utils/format';

/** The attendee badge that hangs beside the sign-in and registration forms. Decoration only: it is not a ticket. */
export default function PassBadge({ name = 'Attendee pass' }: { name?: string }) {
  useZone();
  const { event } = useEvent();
  return (
    <div aria-hidden className="pass-badge">
      <span className="pass-strap pass-strap-a" /><span className="pass-strap pass-strap-b" />
      <div className="pass-card">
        <img src="/venue/skyline.webp" alt="" width={1600} height={900} decoding="async" className="pass-view" />
        <span className="pass-shade" />
        <div className="absolute inset-0 flex flex-col p-5 sm:p-7">
          <span className="mx-auto mb-4 hidden h-3 w-16 rounded-full bg-[#040916] lg:block" />
          <span className="flex items-center gap-3 text-xl font-bold tracking-[0.05em] max-lg:text-base"><img src="/logo-mark.webp" alt="" width={320} height={206} className="h-7 w-auto lg:h-9" />BEYOND</span>
          <span className="mt-auto text-[10px] uppercase tracking-[0.18em] text-neon">Virtual AI Summit</span>
          <span className="mt-1 text-lg font-medium leading-tight tracking-[-0.03em] lg:text-2xl">{name}</span>
          <span className="mt-1.5 flex min-h-[1.2rem] gap-4 text-xs text-ice lg:mt-3 lg:justify-between lg:text-sm">{event && <><span>{shortDay(event.startTime)}</span><span>{time(event.startTime)} {zoneName(event.startTime)}</span></>}</span>
          <span className="pass-bars mt-5" />
        </div>
      </div>
    </div>
  );
}
