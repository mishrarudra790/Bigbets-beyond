import { CSSProperties, useEffect, useRef, useState } from 'react';
import { SmartLink } from './SectionCard';
import type { NewsItem } from './types';

/** Breaking-news style strip. Pauses on hover or keyboard focus; sits in the page flow, so it covers nothing. */
export default function Ticker({ title, speed, items }: { title: string; speed: number; items: NewsItem[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [duration, setDuration] = useState(30);

  // Speed is in pixels per second, so it reads the same however long the announcements are.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => setDuration(Math.max(5, el.scrollWidth / speed));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [speed, items]);

  const list = (copy: boolean) => (
    <ul ref={copy ? undefined : track} aria-hidden={copy || undefined} className={`ticker-track flex min-w-full shrink-0 items-center justify-around ${copy ? 'ticker-copy' : ''}`}>
      {items.map((item, i) => (
        <li key={i} className="flex items-center whitespace-nowrap text-sm text-ice">
          <span aria-hidden className="mx-6 h-1.5 w-1.5 rounded-full bg-neon" />
          {item.url
            ? <SmartLink to={item.url} tabIndex={copy ? -1 : undefined} className="py-3 underline decoration-neon/50 underline-offset-4 hover:text-neon">{item.text}</SmartLink>
            : <span className="py-3">{item.text}</span>}
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label={title} className="ticker flex w-full items-stretch overflow-hidden rounded-2xl border border-white/10 bg-[#111A30]">
      <p className="flex shrink-0 items-center gap-2 bg-red-600 px-3 text-[11px] font-bold uppercase tracking-wider text-white sm:px-5 sm:text-xs">
        <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-white" />{title}
      </p>
      <div className="ticker-window flex min-w-0 flex-1 overflow-hidden" style={{ '--ticker-duration': `${duration}s` } as CSSProperties}>
        {list(false)}
        {list(true)}
      </div>
    </section>
  );
}
