import { useEffect, useRef, useState } from 'react';
import { ArrowOut, Fancy, Reveal } from '../ui';
import GuestCard, { Guest } from './GuestCard';
import styles from './guests.module.css';

const FILTERS: [string, string[]][] = [
  ['AI Leaders', ['AI Leader']], ['Investors', ['Investor']], ['Founders', ['Founder / Co-Founder']], ['Industry Experts', ['Industry Expert']], ['Government Officials', ['Government Official']],
];
const inFilter = (g: Guest, name: string) => {
  const own = FILTERS.find(([n]) => n === name);
  return own ? own[1].includes(g.category ?? '') : !FILTERS.some(([, c]) => c.includes(g.category ?? ''));
};

const GAP = 24;

/** Cards in one row that step to the left every two seconds. The list is repeated once, so it goes round without ever rewinding. */
function Slider({ guests }: { guests: Guest[] }) {
  const track = useRef<HTMLUListElement>(null);
  const held = useRef(0); // until when the visitor is using it
  const [moves, setMoves] = useState(false); // only when they do not all fit
  const [stopped, setStopped] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [over, setOver] = useState(false);
  const count = guests.length;
  const step = () => (track.current?.firstElementChild as HTMLElement).offsetWidth + GAP;

  useEffect(() => {
    const measure = () => setMoves(count * step() - GAP > track.current!.clientWidth + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(track.current!);
    return () => watch.disconnect();
  }, [count]);

  useEffect(() => {
    if (!moves || stopped || over) return;
    const timer = setInterval(() => {
      const el = track.current!;
      const box = el.getBoundingClientRect();
      if (Date.now() < held.current || box.bottom < 0 || box.top > window.innerHeight) return;
      const round = count * step();
      if (el.scrollLeft >= round - 1) el.scrollLeft -= round; // the repeat looks the same, so nobody sees this
      el.scrollBy({ left: step(), behavior: 'smooth' });
    }, 2000);
    return () => clearInterval(timer);
  }, [moves, stopped, over, count]);

  const touched = () => { held.current = Date.now() + 5000; };
  return (
    <>
      <ul
        ref={track} className={`${styles.track} ${moves ? '' : styles.still}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(true)} onPointerLeave={() => setOver(false)}
        onFocus={() => setOver(true)} onBlur={() => setOver(false)} onTouchStart={touched} onTouchEnd={touched} onWheel={touched}
      >
        {(moves ? [...guests, ...guests] : guests).map((g, i) => (
          <li key={`${g.name}-${i}`} className={styles.slide} aria-hidden={i >= count || undefined}><GuestCard guest={g} copy={i >= count} /></li>
        ))}
      </ul>
      {moves && <div className="mt-3 text-center"><button type="button" className="btn-sm" onClick={() => setStopped(!stopped)}>{stopped ? 'Play' : 'Pause'}</button></div>}
    </>
  );
}

/** The guests of the event on screen: a few featured ones first, everybody on request. With nobody published there is no section at all. */
export default function GuestSection({ guests, heading, limit, eyebrow }: { guests: Guest[]; heading: string; limit: number; eyebrow: string }) {
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState('');
  if (!guests.length) return null;
  const featured = guests.filter((g) => g.featured);
  const first = (featured.length ? featured : guests).slice(0, limit);
  const shown = !all ? first : filter ? guests.filter((g) => inFilter(g, filter)) : guests;
  const filters = [...FILTERS.map(([n]) => n), 'Others'].filter((n) => guests.some((g) => inFilter(g, n)));
  return (
    <section id="guests" className="section">
      <div className="container-x">
        <Reveal className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl"><p className="eyebrow">{eyebrow}</p><h2 className="h-section"><Fancy text={heading} /></h2></div>
          <button type="button" className="btn-ghost" aria-expanded={all} onClick={() => { setAll(!all); setFilter(''); }}>{all ? 'Show featured guests' : <>View All Guests<ArrowOut /></>}</button>
        </Reveal>
        {all && (
          <div role="group" aria-label="Guest category" className="mb-6 flex flex-wrap gap-2">
            {['', ...filters].map((f) => <button key={f} type="button" className={`btn-sm ${filter === f ? '!border-neon !text-neon' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f || 'All Guests'}</button>)}
          </div>
        )}
        {all ? (
          <ul className={styles.grid}>
            {shown.map((g, i) => <li key={`${g.name}-${i}`} className={styles.item}><GuestCard guest={g} /></li>)}
          </ul>
        ) : <Slider guests={shown} />}
      </div>
    </section>
  );
}
