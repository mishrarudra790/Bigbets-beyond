import { ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAdSlot, useAds } from '../ads/AdsProvider';
import { get } from '../../services/api';
import { useAttendee, useJoinGate, usePoll } from '../virtual/shared';
import SectionCard from './SectionCard';
import Ticker from './Ticker';
import type { LobbyData, NewsItem } from './types';

const LobbyContext = createContext<LobbyData | null>(null);

/** Fetches the published lobby once for the homepage. Published changes show up without a reload or redeployment. */
export function LobbyProvider({ children }: { children: ReactNode }) {
  const attendee = useAttendee();
  const [data, setData] = useState<LobbyData | null>(null);
  usePoll(() => get<LobbyData>('/lobby', attendee ? { headers: attendee.headers } : {}).then(setData, () => undefined), 20_000, [attendee?.id]);
  return <LobbyContext.Provider value={data}>{children}</LobbyContext.Provider>;
}

/** Small Rooms and Startup Zone side by side and equal in width, then the price card. */
export function LobbyCards() {
  const data = useContext(LobbyContext);
  const gate = useJoinGate();
  // If the lobby cannot be loaded, the rest of the homepage is unaffected.
  if (!data) return null;
  const { rooms, startup, price } = data;
  if (!rooms && !startup && !price) return null;
  return (
    <section id="lobby" aria-label="Virtual event lobby" className="container-x scroll-mt-24 space-y-5 py-8 sm:py-10">
      {(rooms || startup) && (
        <div className={`grid gap-5 ${rooms && startup ? 'md:grid-cols-2' : ''}`}>
          {rooms && <SectionCard kind="rooms" section={rooms} gate={gate} />}
          {startup && <SectionCard kind="startup" section={startup} gate={gate} />}
        </div>
      )}
      {price && <SectionCard kind="price" section={price} gate={gate} />}
    </section>
  );
}

/** The Live Updates strip: the organisers' announcements first, then sponsored messages, clearly marked. */
export function LobbyTicker() {
  const data = useContext(LobbyContext);
  const sponsored = useAdSlot('ticker');
  const { track } = useAds();
  const box = useRef<HTMLDivElement>(null);
  const counted = useRef(new Set<string>());
  useEffect(() => {
    const el = box.current;
    if (!el || !sponsored) return;
    const o = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      for (const a of sponsored.ads) if (!counted.current.has(a.id)) { counted.current.add(a.id); track(a.id, 'impression'); }
    }, { threshold: 0.5 });
    o.observe(el);
    return () => o.disconnect();
  }, [sponsored, track]);

  const items: NewsItem[] = [
    ...(data?.news?.items ?? []),
    ...(sponsored?.ads ?? []).map((a) => ({ text: a.title || a.description || a.sponsor.name, url: a.linkUrl, sponsored: true, sponsor: a.sponsor.name, adId: a.id })),
  ];
  if (!items.length) return null;
  return (
    <section aria-label="Live updates" className="container-x py-3 sm:py-4">
      <div ref={box}><Ticker title={data?.news?.title ?? 'Live Updates'} speed={data?.news?.speed ?? 60} items={items} /></div>
    </section>
  );
}
