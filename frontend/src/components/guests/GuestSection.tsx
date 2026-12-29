import { useState } from 'react';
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
        <ul className={styles.grid}>
          {shown.map((g, i) => <li key={`${g.name}-${i}`} className={styles.item}><GuestCard guest={g} /></li>)}
        </ul>
      </div>
    </section>
  );
}
