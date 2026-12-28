import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useAds } from '../ads/AdsProvider';
import { SmartLink } from './SectionCard';
import type { NewsItem } from './types';

/** A slim navy strip that scrolls right to left. Pauses on hover or keyboard focus; sits in the page flow, so it covers nothing. */
export default function Ticker({ title, speed, items }: { title: string; speed: number; items: NewsItem[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [duration, setDuration] = useState(30);
  const { track: count } = useAds();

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
        <li key={i} className="flex items-center whitespace-nowrap text-sm text-white">
          <span aria-hidden className="mx-6 h-1.5 w-1.5 rounded-full bg-[#9db8ea]" />
          {item.sponsored && (
            <span className="mr-2 inline-flex items-center gap-1 rounded border border-white/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#cfdcf5]">Sponsored{item.sponsor ? ` · ${item.sponsor}` : ''}</span>
          )}
          {item.url
            ? (item.sponsored
              ? <a href={item.url} target="_blank" rel="noopener noreferrer sponsored" tabIndex={copy ? -1 : undefined} onClick={() => item.adId && count(item.adId, 'click')} className="py-3 underline decoration-white/50 underline-offset-4 hover:text-[#cfdcf5]">{item.text}</a>
              : <SmartLink to={item.url} tabIndex={copy ? -1 : undefined} className="py-3 underline decoration-white/50 underline-offset-4 hover:text-[#cfdcf5]">{item.text}</SmartLink>)
            : <span className="py-3">{item.text}</span>}
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label={title} className="ticker flex w-full items-stretch overflow-hidden rounded-full border border-[#b8d6ff30] bg-[#0f1f42]">
      <p className="flex shrink-0 items-center gap-2 bg-electric px-3 text-[11px] font-bold uppercase tracking-wider text-white sm:px-5 sm:text-xs">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" /></svg>
        {title}
      </p>
      <div className="ticker-window flex min-w-0 flex-1 overflow-hidden" style={{ '--ticker-duration': `${duration}s` } as CSSProperties}>
        {list(false)}
        {list(true)}
      </div>
    </section>
  );
}
