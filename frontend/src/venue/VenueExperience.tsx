import { Component, CSSProperties, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccessBadge, ExperienceCardData, useOpenSection } from '../components/experience';
import { useEnterStage } from '../components/mainstage/MainStage';
import type { StageView } from '../components/mainstage/types';
import { Countdown, HeroConfig } from '../components/sections/Hero';
import { useShows } from '../context/SiteContext';
import { SpeakerDetail } from '../components/sections/Speakers';
import TimeZoneSelect from '../components/TimeZoneSelect';
import { Fancy, Modal } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useParticipant } from '../context/ParticipantContext';
import { useFetch } from '../hooks/useFetch';
import { assetUrl } from '../services/api';
import type { Speaker } from '../types';
import { day, time, timeRange, useZone, zoneName } from '../utils/format';
import type { Engine } from './engine/Engine';
import { detectMode, Mode, reducedMotion } from './quality';
import { HUB, indexOf, LAST, SceneId, SCENES, smooth, VenueAction, VenueData } from './scenes';
import './venue.css';

/** The page header lies over the venue and has its own height on phones. */
const headerHeight = () => document.querySelector('header')?.offsetHeight ?? 0;
const Arrow = ({ back = false }: { back?: boolean }) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={back ? 'M19 12H5M11 6l-6 6 6 6' : 'M5 12h14M13 6l6 6-6 6'} /></svg>
);

/** Scrolls the page itself, gently. Any wheel, touch, key or press by the visitor takes over at once. */
function useGlide() {
  const raf = useRef(0);
  const stop = useCallback(() => { cancelAnimationFrame(raf.current); raf.current = 0; }, []);
  useEffect(() => {
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    events.forEach((e) => window.addEventListener(e, stop, { passive: true, capture: true }));
    return () => { stop(); events.forEach((e) => window.removeEventListener(e, stop, { capture: true })); };
  }, [stop]);
  const glide = useCallback((to: number, instant: boolean) => {
    stop();
    const from = window.scrollY;
    const jump = (y: number) => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    if (instant || document.hidden) return jump(to);
    const ms = Math.min(5200, 1300 + (Math.abs(to - from) / window.innerHeight) * 560);
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / ms));
      jump(from + (to - from) * (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2));
      raf.current = t < 1 ? requestAnimationFrame(step) : 0;
    };
    raf.current = requestAnimationFrame(step);
  }, [stop]);
  return { glide, stop };
}

function Pass() {
  const { participant } = useParticipant();
  if (participant.status === 'checking') return null;
  return participant.status === 'approved'
    ? <Link to={`/booking/${participant.id}`} className="venue-link">My booking</Link>
    : <Link to="/register" className="venue-link">Book your seat</Link>;
}

interface PanelProps { kicker: string; title: string; dot?: boolean; lead?: string; text?: string; children?: ReactNode; badge?: ReactNode; first?: boolean }
const Panel = ({ kicker, title, dot = true, lead, text, children, badge, first }: PanelProps) => {
  const Title = first ? 'h1' : 'h2';
  return (
    <>
      <p className="eyebrow venue-kicker">{kicker}</p>
      <Title className="venue-title"><Fancy text={title} dot={dot} /></Title>
      {(lead || badge) && <div className="venue-lead">{lead && <p>{lead}</p>}{badge}</div>}
      {text && <p className="venue-text">{text}</p>}
      {children}
    </>
  );
};

/** What the networking hall offers. Each stage opens the same experience, with the same access check, as the cards further down. */
const STAGE_OF: Partial<Record<SceneId, { key: 'startups' | 'experts' | 'qa'; chip: string; title: string }>> = {
  founders: { key: 'startups', chip: 'Founders', title: 'Founder stage' },
  investors: { key: 'experts', chip: 'Investors', title: 'Investor stage' },
  leaders: { key: 'qa', chip: 'AI leaders', title: 'AI tech leaders' },
};

function Venue({ config }: { config: HeroConfig | null }) {
  const { event } = useEvent();
  const zone = useZone();
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const panels_ = useRef<(HTMLDivElement | null)[]>([]);
  const engine = useRef<Engine | null>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const [mode, setMode] = useState<Mode | null>(null);
  const [ready, setReady] = useState(false);
  const [intro, setIntro] = useState(false);
  const [touring, setTouring] = useState(false);
  const [near, setNear] = useState(true);
  const [walking, setWalking] = useState(false);
  const [hint, setHint] = useState(false);
  const [veil, setVeil] = useState(false);
  /** Where the page was put while the visitor walks freely. Any other position means they scrolled, and want the route back. */
  const parked = useRef<number | null>(null);
  const [speaker, setSpeaker] = useState<Speaker | null>(null);
  /** The guest on the big screen, and whether the screen moves on by itself. */
  const [guest, setGuest] = useState(0);
  const [rotating, setRotating] = useState(true);
  const { glide, stop } = useGlide();
  const calm = mode === 'static' || reducedMotion();

  // The same public endpoints, server checks and pop-ups the rest of the homepage uses.
  const shows = useShows();
  const cards = useFetch<ExperienceCardData[]>('/experience').data;
  const speakers = useFetch<Speaker[]>('/speakers').data;
  const mainStage = useFetch<StageView>('/main-stage').data;
  const section_ = useOpenSection();
  const stageDoor = useEnterStage();
  const blocked = Boolean(speaker || section_.popup || stageDoor.popup);

  // ---------- Scroll ----------
  // Measured when the page changes size, never while scrolling: asking for layout on every frame costs slow phones dearly.
  const place = useRef<{ top: number; length: number; bottom: number } | null>(null);
  const metrics = useCallback(() => {
    if (place.current) return place.current;
    const el = section.current!;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const height = el.offsetHeight;
    return (place.current = { top, length: Math.max(1, height - stage.current!.offsetHeight), bottom: top + height });
  }, []);
  /** Keeps the page, its words and its progress at the scene a free walker is in. */
  const park = useCallback((i: number) => {
    const { top, length } = metrics();
    window.scrollTo({ top: top + (length * i) / LAST, behavior: 'instant' as ScrollBehavior });
    parked.current = window.scrollY;
  }, [metrics]);
  const goTo = useCallback((i: number) => {
    const { top, length } = metrics();
    engine.current?.skipIntro();
    glide(top + (length * Math.min(LAST, Math.max(0, i))) / LAST, calm);
  }, [metrics, glide, calm]);

  useLayoutEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      if (!section.current || !stage.current) return;
      const { top, length, bottom } = metrics();
      if (parked.current !== null && Math.abs(window.scrollY - parked.current) > 24) engine.current?.roam(false);
      const raw = Math.min(LAST, Math.max(0, ((window.scrollY - top) / length) * LAST));
      engine.current?.setTarget(raw);
      const i = Math.round(raw);
      if (i !== activeRef.current) { activeRef.current = i; setActive(i); }
      const shown = 1 - smooth(0.24, 0.44, Math.abs(raw - i));
      const words = panels_.current[i];
      if (words) { words.style.setProperty('--words', shown.toFixed(3)); words.style.setProperty('--move', `${((i - raw) * 170).toFixed(1)}px`); }
      if (bar.current) bar.current.style.transform = `scaleX(${(raw / LAST).toFixed(4)})`;
      // The header is clear glass while the venue is behind it.
      const over = window.scrollY < bottom - headerHeight();
      if (over !== document.documentElement.hasAttribute('data-venue')) document.documentElement.toggleAttribute('data-venue', over);
      setNear(over);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', queue, { passive: true });
    const resized = () => { place.current = null; if (parked.current !== null) park(activeRef.current); queue(); };
    window.addEventListener('resize', resized);
    // Also when something above or inside the page changes height
    const sizes = new ResizeObserver(resized);
    sizes.observe(document.body);
    sizes.observe(section.current!);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', resized);
      sizes.disconnect();
      document.documentElement.removeAttribute('data-venue');
    };
  }, [metrics, park]);

  // ---------- 3D ----------
  const act = useRef<(a: VenueAction) => void>(() => undefined);
  act.current = (a) => {
    if (a.type === 'scene') choose(indexOf(a.id));
    else if (a.type === 'experience') section_.open(a.key);
    else if (a.type === 'stage') { if (mainStage?.enabled) stageDoor.enter(); }
    else setSpeaker(speakers?.find((s) => s._id === a.id) ?? null);
  };

  const animated = config ? config.animation : null;
  useEffect(() => {
    if (animated === null) return;
    // "Animation" in Admin, Homepage already decides whether the opening moves; it keeps that meaning here.
    const first = animated ? detectMode() : 'static';
    setMode(first);
    if (first === 'static') return;
    let gone = false;
    let made: Engine | null = null;
    const load = () => {
      import('./engine/Engine').then(({ Engine: Make }) => {
        if (gone || !canvas.current || !stage.current) return;
        const { top, length } = metrics();
        const start = Math.min(LAST, Math.max(0, ((window.scrollY - top) / length) * LAST));
        const opening = start < 0.05;
        made = new Make(canvas.current, stage.current, first, {
          onReady: () => { setReady(true); setIntro(opening); },
          onFail: () => { engine.current = null; parked.current = null; setWalking(false); setReady(false); setIntro(false); setMode('static'); },
          onIntroEnd: () => setIntro(false),
          onAction: (a) => { setTouring(false); act.current(a); },
          onWalk: (on) => {
            setWalking(on);
            setHint(on);
            if (on) { stop(); setTouring(false); parked.current = window.scrollY; } else { parked.current = null; setVeil(false); }
          },
          onWander: park,
          onHover: (label, x, y) => {
            if (!tag.current) return;
            tag.current.dataset.on = label ? 'true' : 'false';
            if (label) { tag.current.textContent = label; tag.current.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`; }
          },
        }, start, opening);
        engine.current = made;
        if (import.meta.env.DEV) (window as any).__venue = made;
      }).catch(() => { if (!gone) setMode('static'); });
    };
    // After the words, buttons and first picture are on screen and the page has gone quiet.
    const idle = (window as any).requestIdleCallback as ((f: () => void, o: { timeout: number }) => number) | undefined;
    let timer = 0;
    const queue = () => { if (idle) idle(load, { timeout: 1500 }); else timer = window.setTimeout(load, 300); };
    if (document.readyState === 'complete') queue(); else window.addEventListener('load', queue, { once: true });
    return () => {
      gone = true;
      window.clearTimeout(timer);
      window.removeEventListener('load', queue);
      made?.dispose();
      engine.current = null;
      parked.current = null;
      setWalking(false);
      setReady(false);
    };
  }, [animated, metrics, park, stop]);

  const start = event?.startTime ?? '';
  const end = event?.endTime ?? '';
  // Dates are formatted when the event or the visitor's time zone changes, not on every scene change.
  const when = useMemo(() => (start ? { date: day(start), hours: timeRange(start, end), sign: `${day(start)}  ·  ${time(start)} ${zoneName(start)}` } : null), [start, end, zone]);
  const dateLine = when?.sign ?? '';
  const partners = event?.partners;
  const data = useMemo<VenueData>(() => ({
    dateLine,
    stageTitle: mainStage?.screenTitle || 'BEYOND 2027',
    stageSubtitle: mainStage?.screenSubtitle ?? '',
    speakers: (speakers ?? []).map((s) => ({ id: s._id, name: s.name, role: s.designation, organization: s.organization, image: s.image ? assetUrl(s.image) : '' })),
    partners: (partners ?? []).map((p) => p.name).slice(0, 6),
  }), [dateLine, mainStage?.screenTitle, mainStage?.screenSubtitle, speakers, partners]);
  useEffect(() => { if (ready) engine.current?.setData(data); }, [data, ready]);
  useEffect(() => { if (ready) engine.current?.pause('away', !near); }, [near, ready]);
  useEffect(() => { if (ready) engine.current?.pause('dialog', blocked); }, [blocked, ready]);

  // A change of the reduced-motion setting is respected straight away.
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => { if (q.matches) { engine.current?.dispose(); engine.current = null; parked.current = null; setWalking(false); setReady(false); setIntro(false); setMode('static'); } };
    q.addEventListener('change', change);
    return () => q.removeEventListener('change', change);
  }, []);

  // ---------- Tour ----------
  useEffect(() => {
    if (!touring) return;
    if (blocked || active === LAST) { if (active === LAST || blocked) setTouring(false); return; }
    const t = window.setTimeout(() => goTo(active + 1), active === 0 ? 900 : 5200);
    return () => window.clearTimeout(t);
  }, [touring, active, blocked, goTo]);
  useEffect(() => {
    if (!touring) return;
    const end_ = (e: Event) => { if (!(e.target as Element | null)?.closest?.('[data-tour]')) setTouring(false); };
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    events.forEach((e) => window.addEventListener(e, end_, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, end_));
  }, [touring]);
  const choose = (i: number) => {
    setTouring(false);
    const e = engine.current;
    if (!e?.walking) return goTo(i);
    // Someone walking freely stays free: they are set down in the chosen scene behind a short fade.
    setVeil(true);
    window.setTimeout(() => { void e.visit(i).then(() => { if (e.walking) park(i); setVeil(false); }); }, 260);
  };
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(false), 9000);
    return () => window.clearTimeout(t);
  }, [hint]);
  useEffect(() => {
    if (!walking) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) engine.current?.roam(false); };
    // Heard before any pop-up closes itself, so Escape there closes only the pop-up.
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [walking]);
  const leave = () => {
    setTouring(false);
    engine.current?.skipIntro();
    const el = section.current!;
    glide(el.getBoundingClientRect().bottom + window.scrollY - headerHeight() + 1, calm);
  };

  // ---------- Guests on the big screen ----------
  const many = (speakers?.length ?? 0) > 1;
  useEffect(() => { if (ready) engine.current?.feature(guest); }, [guest, ready]);
  useEffect(() => {
    if (!rotating || !many || calm || blocked || walking || SCENES[active].id !== 'speakers') return;
    const t = window.setTimeout(() => setGuest((g) => (g + 1) % speakers!.length), 6000);
    return () => window.clearTimeout(t);
  }, [rotating, many, calm, blocked, walking, active, guest, speakers]);
  const turn = (by: number) => { setRotating(false); setGuest((g) => (g + by + speakers!.length) % speakers!.length); };

  // Left and right move between the stops, as the arrows on screen do.
  const chooser = useRef<(i: number) => void>(() => undefined);
  chooser.current = choose;
  useEffect(() => {
    if (!near || walking || blocked) return;
    const key = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!by || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable], [role=dialog]')) return;
      const { top, length } = metrics();
      if (window.scrollY > top + length + 60) return;
      const i = Math.min(LAST, Math.max(0, activeRef.current + by));
      if (i !== activeRef.current) { e.preventDefault(); chooser.current(i); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [near, walking, blocked, metrics]);

  // ---------- Words ----------
  const card = (key: string) => cards?.find((c) => c.key === key);
  const chips = (
    <ul className="venue-chips" aria-label="Networking stages">
      {SCENES.slice(HUB).map((s, i) => (
        <li key={s.id}><button type="button" aria-current={active === HUB + i ? 'true' : undefined} onClick={() => choose(HUB + i)}>{STAGE_OF[s.id]?.chip ?? 'All'}</button></li>
      ))}
    </ul>
  );
  const experience = (key: 'qa' | 'experts' | 'startups' | 'networking', kicker: string, title: string) => {
    const c = card(key);
    return (
      <Panel kicker={kicker} title={title} lead={c?.title} text={c?.description} badge={c && <AccessBadge access={c.access} state={c.state} />}>
        {chips}
        <div className="venue-actions">
          {c ? <button type="button" className="venue-btn" disabled={section_.busy === key} onClick={() => section_.open(key)}>{section_.busy === key ? 'Checking…' : c.buttonText}<Arrow /></button>
            : cards && <p className="venue-text">Details will be announced soon.</p>}
        </div>
        {section_.error && <p role="alert" className="venue-error">{section_.error}</p>}
      </Panel>
    );
  };
  const stageRoom = (id: 'founders' | 'investors' | 'leaders') => experience(STAGE_OF[id]!.key, `Networking · Stage ${String(indexOf(id) - HUB).padStart(2, '0')}`, STAGE_OF[id]!.title);
  const shown = speakers?.[guest % (speakers.length || 1)];

  const panels: Record<SceneId, ReactNode> = {
    skyline: (
      <Panel first dot={false} kicker={config?.subKicker || 'Virtual Global AI Summit'} title={config?.kicker || event?.name || 'BEYOND 2027'} text={config ? [config.line1, config.line2].filter(Boolean).join(' ') : undefined}>
        <p className="venue-date">{when && <><span>{when.date}</span><span aria-hidden>·</span><span>{when.hours}</span></>}</p>
        <div className="venue-actions">
          <button type="button" className="venue-btn" onClick={() => choose(1)}>Enter venue<Arrow /></button>
          {config && shows('registration') && <Link to={config.registerUrl} className="venue-link">{config.registerText}</Link>}
        </div>
      </Panel>
    ),
    atrium: (
      <Panel kicker="Welcome to BEYOND" title="The atrium" text={config?.description}>
        <div className="venue-actions"><Link to="/#about" className="venue-btn">Explore the summit<Arrow /></Link>{shows('registration') && <Pass />}</div>
      </Panel>
    ),
    speakers: (
      <Panel kicker="Guest gallery" title="Meet our guests" text={speakers && !speakers.length ? 'Guests will be announced soon.' : undefined}>
        {shown && (
          <>
            <p className="venue-guest" aria-live={rotating && !calm ? 'off' : 'polite'}><strong>{shown.name}</strong><span>{[shown.designation, shown.organization].filter(Boolean).join(', ')}</span></p>
            {many && (
              <div className="venue-pager">
                <button type="button" className="venue-round" aria-label="Previous guest" onClick={() => turn(-1)}><Arrow back /></button>
                <span>{(guest % speakers!.length) + 1} / {speakers!.length}</span>
                <button type="button" className="venue-round" aria-label="Next guest" onClick={() => turn(1)}><Arrow /></button>
                {!calm && <button type="button" className="venue-link" onClick={() => setRotating(!rotating)}>{rotating ? 'Pause' : 'Play'}</button>}
              </div>
            )}
          </>
        )}
        <div className="venue-actions">
          {shown && <button type="button" className="venue-btn" onClick={() => { setRotating(false); setSpeaker(shown); }}>View profile<Arrow /></button>}
          <Link to="/#speakers" className={shown ? 'venue-link' : 'venue-btn'}>View all guests{!shown && <Arrow />}</Link>
        </div>
      </Panel>
    ),
    stage: (
      <Panel kicker={when ? `${when.date} · ${when.hours}` : mainStage?.eyebrow || 'Keynotes and panels'} title="The main stage">
        <div className="venue-actions">
          {mainStage?.enabled && <button type="button" className="venue-btn" disabled={stageDoor.busy} onClick={() => stageDoor.enter()}>{stageDoor.busy ? 'Checking your access…' : mainStage.buttonText}<Arrow /></button>}
          {shows('agenda') && <Link to="/#agenda" className={mainStage?.enabled ? 'venue-link' : 'venue-btn'}>View agenda</Link>}
        </div>
        {mainStage?.enabled && !mainStage.open && <p className="venue-note">Coming soon. The Main Stage is not open yet.</p>}
        {stageDoor.error && <p role="alert" className="venue-error">{stageDoor.error}</p>}
      </Panel>
    ),
    networking: experience('networking', 'Virtual rooms', 'Networking stages'),
    founders: stageRoom('founders'),
    investors: stageRoom('investors'),
    leaders: stageRoom('leaders'),
  };

  return (
    <>
      <section id="home" ref={section} aria-label="Virtual venue" className="venue" style={{ '--scenes': LAST } as CSSProperties} data-mode={mode === 'static' ? 'static' : ready ? 'live' : 'loading'} data-walk={walking || undefined}>
        <div ref={stage} className="venue-stage">
          <div aria-hidden className="venue-stills">
            {SCENES.map((s, i) => (i === 0 || (Math.abs(i - active) <= 1 && !ready)) && (
              <picture key={s.id} data-on={i === active}>
                <source media="(max-aspect-ratio: 1/1)" srcSet={`/venue/${s.id}-tall.webp`} width={720} height={1280} />
                <img src={`/venue/${s.id}.webp`} alt="" width={1600} height={900} decoding="async" {...(i === 0 ? { fetchpriority: 'high' } : {})} />
              </picture>
            ))}
          </div>
          {mode !== 'static' && <canvas key="view" ref={canvas} aria-hidden className="venue-canvas" />}
          <div aria-hidden className="venue-shade" />
          <div ref={tag} aria-hidden className="venue-tag" data-on="false" />

          {SCENES.map((s, i) => (
            <div key={s.id} ref={(el) => { panels_.current[i] = el; }} className="venue-panel" data-on={i === active && !walking} {...(i === active && !walking ? {} : { inert: '' })}>{panels[s.id]}</div>
          ))}

          <div aria-hidden className="venue-veil" data-on={veil} />
          <p className="venue-hint" data-on={walking && hint} role="status">{walking && hint && (
            <><span className="venue-hint-mouse">Drag to look around. Click the floor or use the arrow keys to walk. Scroll to return to the guided route.</span><span className="venue-hint-touch">Drag to look around. Tap the floor to walk there.</span></>
          )}</p>

          <div className="venue-top">
            {ready && !intro && (
              <button type="button" className="venue-skip venue-free" aria-pressed={walking} onClick={() => engine.current?.roam(!walking)}>
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={walking ? 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3' : 'M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5'} /></svg>
                {walking ? 'Guided route' : 'Walk freely'}
              </button>
            )}
            <button type="button" className="venue-skip" data-leave onClick={() => (intro ? (engine.current?.skipIntro(), setIntro(false)) : leave())}>{intro ? 'Skip Animation' : 'Skip to event details'}</button>
          </div>

          <p aria-hidden className="venue-cue" data-on={!walking && active < LAST}><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v16M6 14l6 6 6-6" /></svg>Scroll to explore</p>
          <nav aria-label="Venue" className="venue-nav">
            <p className="sr-only" role="status">{SCENES[active].label}</p>
            <button type="button" data-tour className="venue-tour" aria-label={touring ? 'Pause tour' : 'Play tour'}
              onClick={() => { if (touring) { stop(); setTouring(false); } else { if (active === LAST) goTo(0); setTouring(true); } }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d={touring ? 'M9 6v12M15 6v12' : 'M8 5.5v13L18.5 12z'} /></svg>
              <span>{touring ? 'Pause tour' : 'Play tour'}</span>
            </button>
            <ol className="venue-list">
              {SCENES.slice(0, HUB + 1).map((s, i) => (
                <li key={s.id}><button type="button" aria-label={s.label} aria-current={i === Math.min(HUB, active) ? 'step' : undefined} onClick={() => choose(i)}><small>{String(i + 1).padStart(2, '0')}</small><span>{s.label}</span></button></li>
              ))}
            </ol>
            <div className="venue-steps">
              <button type="button" className="venue-round" aria-label="Previous stop" disabled={active === 0} onClick={() => choose(active - 1)}><Arrow back /></button>
              {active === LAST ? (
                <button type="button" className="venue-round" aria-label="Back to the start" onClick={() => choose(0)}><svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 5v5h5M4.6 10a8 8 0 1 1-.4 4.5" /></svg></button>
              ) : <button type="button" className="venue-round" aria-label="Next stop" onClick={() => choose(active + 1)}><Arrow /></button>}
            </div>
            <span aria-hidden className="venue-progress"><span ref={bar} /></span>
          </nav>
        </div>
      </section>

      {/* The existing countdown and time zone choice, straight after the venue. */}
      {start && (
        <div className="container-x space-y-4 py-8 sm:py-10">
          {shows('countdown') && <Countdown to={start} end={end} label={config?.countdownLabel ?? ''} />}
          <div className="flex flex-wrap items-center justify-center gap-3"><TimeZoneSelect />{config && <Link to={config.exploreUrl} className="btn-ghost">{config.exploreText}</Link>}</div>
        </div>
      )}

      {section_.popup}
      {stageDoor.popup}
      {speaker && <Modal title={speaker.name} onClose={() => setSpeaker(null)}><SpeakerDetail speaker={speaker} /></Modal>}
    </>
  );
}

/** If anything in the venue breaks, the original opening section takes its place and the site carries on. */
class Safety extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { document.documentElement.removeAttribute('data-venue'); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export default function VenueExperience({ config, fallback }: { config: HeroConfig | null; fallback: ReactNode }) {
  return <Safety fallback={fallback}><Venue config={config} /></Safety>;
}
