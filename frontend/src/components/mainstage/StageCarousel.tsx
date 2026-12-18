import { CSSProperties, PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { assetUrl } from '../../services/api';
import type { StageGuest } from './types';

/** Cards on each side of the centre and the card width, for the carousel's own width. */
function layoutFor(width: number) {
  if (width >= 640) return { side: 2, card: Math.min(220, width / 4.4) }; // desktop and tablet: five portraits
  if (width >= 460) return { side: 1, card: Math.min(220, width / 2.9) }; // small tablet: three
  return { side: 1, card: Math.min(250, width * 0.6) }; // mobile: one, with the neighbours peeking in
}

/** The shortest signed distance from the centre card, so the ring wraps around. */
const offsetOf = (i: number, active: number, n: number) => {
  let o = (((i - active) % n) + n) % n;
  if (o > n / 2) o -= n;
  return o;
};

interface Props {
  guests: StageGuest[];
  autoRotate: boolean;
  intervalSec: number;
  direction: 'rtl' | 'ltr';
}

/**
 * A curved, panoramic 3D carousel of Elite Guest portraits. The centre card is largest; the others step back in size and angle.
 * Rotates on its own (paused on hover, keyboard focus, a tap, the Pause button, a hidden tab or reduced motion),
 * with arrows, dots and swipe.
 */
export default function StageCarousel({ guests, autoRotate, intervalSec, direction }: Props) {
  const n = guests.length;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);
  const [active, setActive] = useState(0);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [paused, setPaused] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const previous = useRef<Map<string, number>>(new Map());
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [n > 0]);

  // A guest added or removed keeps the same person in the centre when possible.
  const centreId = guests[active]?._id;
  useEffect(() => {
    if (!n) return;
    const keep = guests.findIndex((g) => g._id === centreId);
    setActive(keep >= 0 ? keep : Math.min(active, n - 1));
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (by: number) => { if (n > 1) setActive((a) => (((a + by) % n) + n) % n); };
  const forward = direction === 'rtl' ? 1 : -1; // right-to-left: the next guest slides in from the right

  const running = autoRotate && !still && n > 1 && !hover && !focus && !paused && !revealed;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') step(forward); }, Math.max(1500, intervalSec * 1000));
    return () => window.clearInterval(id);
  }, [running, intervalSec, forward, n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!n) return <p className="mx-auto max-w-md rounded-2xl border border-line/70 bg-slate2/90 px-6 py-6 text-center text-sm text-soft">Our Elite Guests will be announced soon.</p>;

  const { side: maxSide, card } = layoutFor(width);
  const side = Math.min(maxSide, Math.floor((n - 1) / 2) + (n % 2 === 0 && n > 1 ? 1 : 0));
  const spacing = card * (width < 520 ? 0.78 : 0.74);

  const onPointerDown = (e: PointerEvent) => { if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY }; };
  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - s.y)) { setRevealed(null); step(dx < 0 ? 1 : -1); }
  };

  const nextPrevious = new Map<string, number>();
  const centre = guests[active];

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Elite Guests"
      className="relative"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocus(false); }}
    >
      <div
        ref={box}
        className="stage-carousel relative mx-auto touch-pan-y select-none overflow-hidden"
        style={{ height: card * 1.42 + 34 }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
      >
        <ul className="absolute inset-0 [transform-style:preserve-3d]" style={{ perspective: 1400 }}>
          {guests.map((g, i) => {
            const o = offsetOf(i, active, n);
            const d = Math.abs(o);
            const shown = d <= side;
            const before = previous.current.get(g._id);
            nextPrevious.set(g._id, o);
            // A card that wraps from one end of the ring to the other moves instantly, out of sight, instead of flying across.
            const jump = before !== undefined && Math.abs(before - o) > 1;
            const x = o * spacing * (1 - d * 0.05);
            const style: CSSProperties = {
              width: card,
              marginLeft: -card / 2,
              transform: `translateX(${x}px) translateY(${d * d * 4}px) translateZ(${-d * 90}px) rotateY(${-o * 14}deg) scale(${1 - d * 0.1})`,
              opacity: shown ? 1 - d * 0.12 : 0,
              zIndex: 20 - d,
              transition: jump || still ? 'none' : 'transform 750ms cubic-bezier(.22,.8,.26,1), opacity 600ms ease',
              pointerEvents: shown ? 'auto' : 'none',
            };
            const open = revealed === g._id;
            return (
              <li key={g._id} className="absolute left-1/2 top-3" style={style} aria-hidden={!shown} ref={(el) => { if (el) el.inert = !shown; }}>
                <button
                  type="button"
                  className={`stage-card group block w-full text-left ${o === 0 ? 'stage-card-centre' : ''}`}
                  aria-label={`${g.name}, ${g.designation}, ${g.organization}${g.featured ? ', featured guest' : ''}`}
                  aria-current={o === 0 ? 'true' : undefined}
                  onClick={() => { if (o === 0) setRevealed(open ? null : g._id); else { setActive(i); setRevealed(g._id); } }}
                >
                  <span className="relative block aspect-[3/4] overflow-hidden rounded-[14px] bg-line/40">
                    <img src={assetUrl(g.image)} alt="" width={480} height={640} loading={d <= 1 ? 'eager' : 'lazy'} decoding="async" draggable={false} className="h-full w-full object-cover" />
                    {g.featured && <span className="absolute left-2 top-2 rounded-full bg-electric px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow">Featured</span>}
                    <span className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0d1c36]/95 via-[#0d1c36]/70 to-transparent px-3 pb-3 pt-10 text-white transition duration-300 ${open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`}>
                      <span className="block font-display text-sm font-semibold leading-tight sm:text-base">{g.name}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-white/85 sm:text-xs">{g.designation}</span>
                      <span className="block text-[11px] font-semibold leading-snug text-[#b9cdf2] sm:text-xs">{g.organization}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {/* Remembered after rendering, so the next move can tell which card wrapped around. */}
      <RememberOffsets target={previous} value={nextPrevious} />

      <p className="sr-only" aria-live={running ? 'off' : 'polite'}>{`Guest ${active + 1} of ${n}: ${centre.name}, ${centre.designation}, ${centre.organization}`}</p>

      {n > 1 && (
        <div className="mx-auto mt-4 flex w-fit max-w-full items-center justify-center gap-2 rounded-full border border-line/70 bg-slate2/95 px-2 py-1.5 shadow-[var(--shadow-soft)] sm:gap-3">
          <button type="button" className="stage-arrow" aria-label="Previous guest" onClick={() => { setRevealed(null); step(-1); }}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
          </button>
          {n <= 15 ? (
            <div className="flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Choose a guest">
              {guests.map((g, i) => (
                <button key={g._id} type="button" aria-label={`Show ${g.name}`} aria-current={i === active ? 'true' : undefined} onClick={() => { setRevealed(null); setActive(i); }}
                  className="flex h-6 w-6 items-center justify-center">
                  <span className={`block rounded-full transition-all duration-300 ${i === active ? 'h-2.5 w-6 bg-electric' : 'h-2 w-2 bg-ice/25 hover:bg-ice/50'}`} />
                </button>
              ))}
            </div>
          ) : (
            <p className="min-w-[4.5rem] text-center text-sm font-semibold tabular-nums text-ice">{active + 1} / {n}</p>
          )}
          <button type="button" className="stage-arrow" aria-label="Next guest" onClick={() => { setRevealed(null); step(1); }}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
          </button>
          {autoRotate && !still && (
            <button type="button" className="stage-arrow" aria-pressed={paused} aria-label={paused ? 'Play rotation' : 'Pause rotation'} onClick={() => setPaused((p) => !p)}>
              {paused
                ? <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
                : <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function RememberOffsets({ target, value }: { target: { current: Map<string, number> }; value: Map<string, number> }) {
  useEffect(() => { target.current = value; });
  return null;
}
