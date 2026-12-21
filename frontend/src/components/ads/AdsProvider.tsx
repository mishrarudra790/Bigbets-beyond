import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_ORIGIN, get, post } from '../../services/api';
import { usePoll } from '../virtual/shared';

export type AdEvent = 'impression' | 'click' | 'video_start' | 'video_complete';
export interface AdItem {
  id: string; placement: string; format?: string; thumbnail?: string; autoplay?: boolean; muted?: boolean; sponsor: { name: string; logo: string; website: string; tier: string };
  title: string; description: string; image: string; mobileImage: string; video: string; linkUrl: string; buttonText: string; durationSec: number; roomId: string | null;
}
export interface AdSlotData { rotationSec: number; ads: AdItem[] }

interface Ctx { slots: Record<string, AdSlotData>; blank: string[]; track: (adId: string, type: AdEvent) => void }
const AdsContext = createContext<Ctx>({ slots: {}, blank: [], track: () => undefined });

/** A random id kept in this browser so unique viewers can be counted. It holds no personal data. */
function viewerId() {
  try {
    const saved = localStorage.getItem('ad-viewer');
    if (saved && /^[a-f0-9]{16,32}$/.test(saved)) return saved;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('ad-viewer', id);
    return id;
  } catch {
    return Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }
}

/** Fetches the live advertisements (so published changes appear without a reload) and sends view and click counts. */
export function AdsProvider({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<Record<string, AdSlotData>>({});
  const [blank, setBlank] = useState<string[]>([]);
  usePoll(() => get<{ placements: Record<string, AdSlotData>; blank?: string[] }>('/ads').then((d) => { setSlots(d.placements); setBlank(d.blank ?? []); }, () => undefined), 60_000);

  const viewer = useMemo(viewerId, []);
  const queue = useRef<{ adId: string; type: AdEvent }[]>([]);
  const timer = useRef(0);
  const flush = useCallback((leaving = false) => {
    window.clearTimeout(timer.current);
    const events = queue.current.splice(0, 60);
    if (!events.length) return;
    const body = JSON.stringify({ viewer, events });
    if (leaving && navigator.sendBeacon) navigator.sendBeacon(`${API_ORIGIN}/api/ads/events`, new Blob([body], { type: 'application/json' }));
    else post('/ads/events', { viewer, events }).catch(() => undefined);
    if (queue.current.length) timer.current = window.setTimeout(() => flush(), 1000);
  }, [viewer]);
  const track = useCallback((adId: string, type: AdEvent) => {
    queue.current.push({ adId, type });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flush(), type === 'click' ? 0 : 3000);
  }, [flush]);
  useEffect(() => {
    const leave = () => { if (document.visibilityState === 'hidden') flush(true); };
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', () => flush(true));
    return () => document.removeEventListener('visibilitychange', leave);
  }, [flush]);

  const value = useMemo(() => ({ slots, blank, track }), [slots, blank, track]);
  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export const useAds = () => useContext(AdsContext);

/** The live ads of one placement (for a single room, also the ads meant for every room). */
export function useAdSlot(placement: string, targetId?: string | null): AdSlotData | null {
  const { slots } = useAds();
  const slot = slots[placement];
  return useMemo(() => {
    if (!slot) return null;
    const ads = targetId === undefined ? slot.ads : slot.ads.filter((a) => !a.roomId || a.roomId === targetId);
    return ads.length ? { ...slot, ads } : null;
  }, [slot, targetId]);
}
