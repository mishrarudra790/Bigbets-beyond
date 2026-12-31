import { BASE } from '../services/base';
import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useEvent } from './EventContext';
import type { Guest } from '../components/guests/GuestCard';
import { Spinner } from '../components/ui';
import { usePoll } from '../components/virtual/shared';
import { get, previewing, stopPreview } from '../services/api';

/** Event Mode as the server tells it: which event the website shows now, and which of its parts. The server refuses everything hidden by itself. */
export type EventPart = 'homepage' | 'hero' | 'speakers' | 'agenda' | 'registration' | 'ticketing' | 'stage' | 'qa' | 'experts' | 'startups' | 'networking' | 'sponsorships' | 'ads' | 'ticker' | 'countdown' | 'nav';
export interface Feature { key: string; title: string; text: string; buttonText: string; url: string }
export interface TempEvent {
  slug: string; name: string; title: string; subtitle: string; description: string; organizer: string; audience: string;
  startTime: string; endTime: string; timeZone: string; format: 'virtual' | 'in-person' | 'hybrid'; platform: string; venue: string; formatNote: string;
  banner: string; thumbnail: string; completed: boolean; agendaPdf?: string; screenImage?: string; showcase?: boolean;
  speakers: Guest[];
  guestsHeading?: string; guestsLimit?: number;
  agenda: { startTime: string; endTime: string; title: string; description: string; speaker: string }[];
  sponsors: { name: string; category: string; logo: string; website: string }[];
  ticker: { text: string; url: string }[];
  features: Feature[];
  registration: {
    state: 'open' | 'soon' | 'closed' | 'full'; opensAt: string | null; closesAt: string | null; approval: boolean;
    fields: Record<string, 'required' | 'optional' | 'hidden'>; categories: string[]; questions: { id: string; label: string; type: 'text' | 'choice'; options: string[]; required: boolean }[];
  } | null;
  ctaText: string; ctaUrl: string; visibility: Record<EventPart, boolean>;
}
export interface Site { mode: 'normal' | 'summit' | 'event'; preview: boolean; visibility: Record<EventPart, boolean> | null; normalPage: { title: string; text: string }; event: TempEvent | null }

const SUMMIT: Site = { mode: 'summit', preview: false, visibility: null, normalPage: { title: '', text: '' }, event: null };
const HINT = 'site-mode';
const lastMode = () => { try { return localStorage.getItem(HINT); } catch { return null; } };

// index.html may have asked already. Taken here, at import, because the homepage uses the same answer and then clears it.
const early = window.__home?.then((h) => { if (!h.site) throw new Error('older answer'); return h.site; });
early?.catch(() => undefined);
let first = true;
const load = () => {
  const ask = () => get<Site>('/event-mode');
  if (first && early) { first = false; return early.catch(ask); }
  first = false;
  return ask();
};

const Ctx = createContext<{ site: Site; pending: boolean; accept: (next: Site) => void }>({ site: SUMMIT, pending: false, accept: () => undefined });
export const useSite = () => useContext(Ctx);
/** Whether a part of the BEYOND summit is shown. */
export const useShows = () => {
  const { site } = useSite();
  return (part: EventPart) => site.mode === 'summit' && site.visibility?.[part] !== false;
};

export function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSite] = useState<Site | null>(null);
  const [failed, setFailed] = useState(false);
  const accept = useCallback((next: Site) => {
    setSite((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)); // the same object until something really changes
    if (!next.preview) try { localStorage.setItem(HINT, next.mode); } catch { /* storage blocked */ }
  }, []);
  const checked = useRef(0);
  const check = () => { checked.current = Date.now(); return load().then(accept, () => setFailed(true)); };
  // A switch by the Super Admin, or a scheduled one, reaches open pages within a minute, or as soon as the server refuses something hidden.
  usePoll(check, 60_000);
  useEffect(() => {
    const now = () => { if (Date.now() - checked.current > 3000) check(); };
    window.addEventListener('event-mode:check', now);
    return () => window.removeEventListener('event-mode:check', now);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Only somebody who last saw the summit sees it at once. Everybody else, first visitors included, waits for the answer, so the summit never flashes up.
  const pending = !site && !failed && (previewing() !== '' || lastMode() !== 'summit');
  const value = useMemo(() => ({ site: site ?? SUMMIT, pending, accept }), [site, pending, accept]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function NoIndex() {
  useEffect(() => {
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' });
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  return null;
}

/** For pages of the summit: while they are hidden, visitors are taken to the homepage and search engines are told not to list the address. */
export function SummitOnly({ parts = [], any = false, children }: { parts?: EventPart[]; any?: boolean; children: ReactNode }) {
  const { site, pending } = useSite();
  const shows = useShows();
  if (pending) return <Spinner />;
  const open = site.mode === 'summit' && (!parts.length || (any ? parts.some(shows) : parts.every(shows)));
  if (open) return <>{children}</>;
  return <><NoIndex /><Navigate to={parts.includes('registration') && site.event?.registration ? '/#register' : '/'} replace /></>;
}

const SUMMIT_TITLE = 'Virtual AI Event Summit 2027'; // as written in index.html
/** The page title and description of whichever event is shown. The summit keeps the ones in index.html. */
export function SiteMeta() {
  const { site } = useSite();
  const { reload } = useEvent();
  const { pathname } = useLocation();
  useEffect(() => { if (site.mode === 'summit') reload(); }, [site.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // A temporary event names every page; the regular website names its homepage only.
  const title = site.mode === 'event' ? site.event?.title : site.mode === 'normal' && pathname === '/' ? site.normalPage.title : '';
  const text = site.mode === 'event' ? site.event?.subtitle || site.event?.description : site.normalPage.text;
  useEffect(() => {
    if (!title) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const before = meta?.content ?? '';
    document.title = title;
    try { if (site.mode === 'event') localStorage.setItem('site-title', title); } catch { /* storage blocked */ }
    if (meta && text) meta.content = text.slice(0, 160);
    return () => { document.title = SUMMIT_TITLE; if (meta) meta.content = before; };
  }, [title, text]);
  return null;
}

/** Only the Super Admin ever sees this: the server ignores a preview from anybody else. */
export function PreviewBar() {
  const { site } = useSite();
  if (!site.preview) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t border-line bg-navy px-4 py-2 text-sm text-ice">
      <span><b>Preview:</b> {site.mode === 'event' ? site.event?.name : site.mode === 'normal' ? 'Normal Website' : 'BEYOND – Global AI Summit'}. Only you can see this.</span>
      <button type="button" className="min-h-[44px] font-semibold text-neon underline" onClick={() => { stopPreview(); window.location.assign(`${BASE}/admin/dashboard/event-mode`); }}>Exit preview</button>
    </div>
  );
}

export const EventHidden = () => (
  <div className="container-x max-w-2xl py-24 text-center">
    <NoIndex />
    <h1 className="h-section">This event is not being shown right now</h1>
    <p className="mt-4 text-soft">Your registration is safe. Please come back closer to the event, or contact the organisers.</p>
    <Link to="/" className="btn-primary mt-6">Go home</Link>
  </div>
);
