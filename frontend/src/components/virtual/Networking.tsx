import { useEffect, useRef, useState } from 'react';
import { api, errorMessage, get } from '../../services/api';
import { Alert, Avatar } from '../ui';
import { ICONS, Icon } from './shared';

interface Profile { _id: string; name: string; designation: string; organization: string; country: string; image: string; biography: string; linkedin: string; category: string; industry: string }
interface Data { guests: Profile[]; countries: string[]; industries: string[] }
const CATEGORIES = ['Speaker', 'Investor', 'Founder', 'AI Expert'];

const count = (id: string, what: 'view' | 'linkedin-click') => api.post(`/virtual/guests/${id}/${what}`).catch(() => undefined);

function Card({ p }: { p: Profile }) {
  const ref = useRef<HTMLLIElement>(null);
  // A profile counts as viewed once per visit, when it scrolls into sight.
  useEffect(() => {
    const key = `viewed:${p._id}`;
    if (sessionStorage.getItem(key) || !ref.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { sessionStorage.setItem(key, '1'); count(p._id, 'view'); io.disconnect(); } }, { threshold: 0.6 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [p._id]);
  return (
    <li ref={ref} className="glass flex flex-col p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-18px_rgba(123,44,255,0.6)] motion-reduce:hover:translate-y-0">
      <div className="flex items-start gap-4">
        <Avatar name={p.name} image={p.image} className="h-20 w-20 shrink-0 rounded-2xl !text-2xl" />
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold leading-snug">{p.name}</h3>
          <p className="text-sm text-soft">{p.designation}</p>
          <p className="text-sm text-neon">{p.organization}</p>
          <p className="mt-0.5 text-xs text-soft">{p.country}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-purple2/40 bg-purple2/10 px-2.5 py-0.5 text-violet-200">{p.category}</span>
        {p.industry && <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-ice/90">{p.industry}</span>}
      </div>
      {p.biography && <p className="mt-3 line-clamp-4 text-sm text-soft">{p.biography}</p>}
      <div className="mt-auto pt-4">
        {p.linkedin ? (
          <a href={p.linkedin} target="_blank" rel="noopener noreferrer" onClick={() => count(p._id, 'linkedin-click')} className="btn-ghost w-full gap-2 hover:!border-[#0A66C2] hover:!text-[#6db3ff]" aria-label={`Connect with ${p.name} on LinkedIn (opens in a new tab)`}>
            <Icon d={ICONS.linkedin} className="h-4 w-4 fill-current stroke-none" />Connect on LinkedIn
          </a>
        ) : <p className="text-center text-xs text-soft">LinkedIn profile not shared</p>}
      </div>
    </li>
  );
}

export default function Networking() {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [country, setCountry] = useState('');
  const [industry, setIndustry] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const facets = useRef<{ countries: string[]; industries: string[] }>({ countries: [], industries: [] });

  useEffect(() => {
    let live = true;
    setLoading(true);
    const id = window.setTimeout(() => {
      get<Data>('/virtual/guests', { params: { q: q || undefined, category: category || undefined, country: country || undefined, industry: industry || undefined } }).then(
        (d) => { if (!live) return; if (!q && !category && !country && !industry) facets.current = { countries: d.countries, industries: d.industries }; setData(d); setError(''); },
        (e) => live && setError(errorMessage(e)),
      ).finally(() => live && setLoading(false));
    }, q ? 250 : 0);
    return () => { live = false; window.clearTimeout(id); };
  }, [q, category, country, industry]);

  const sel = 'input !min-h-[42px] sm:max-w-[190px]';
  const clear = q || category || country || industry;
  return (
    <div>
      <header className="mb-6 max-w-2xl"><h2 className="h-section !text-3xl">Global Networking</h2><p className="mt-2 text-soft">Meet the speakers, founders, investors and AI experts at BEYOND. Only professional details approved for public display are shown.</p></header>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="glass mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="block flex-1 sm:min-w-[220px]"><span className="label">Search by name, company or designation</span>
          <span className="relative block"><Icon d={ICONS.search} className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-soft" /><input className="input !min-h-[42px] !pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search guests" /></span>
        </label>
        <label className="block"><span className="label">Category</span><select className={sel} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block"><span className="label">Country</span><select className={sel} value={country} onChange={(e) => setCountry(e.target.value)}><option value="">All</option>{facets.current.countries.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block"><span className="label">Industry</span><select className={sel} value={industry} onChange={(e) => setIndustry(e.target.value)}><option value="">All</option>{facets.current.industries.map((c) => <option key={c}>{c}</option>)}</select></label>
        {clear && <button type="button" className="btn-sm" onClick={() => { setQ(''); setCategory(''); setCountry(''); setIndustry(''); }}>Clear filters</button>}
      </form>
      {error && <Alert>{error}</Alert>}
      {loading && !data && <p role="status" className="py-12 text-center text-soft">Loading profiles…</p>}
      {data && (data.guests.length ? (
        <ul className={`grid gap-5 sm:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>{data.guests.map((p) => <Card key={p._id} p={p} />)}</ul>
      ) : <p className="feature-card px-6 py-12 text-center text-soft">{clear ? 'No guests match these filters.' : 'Guest profiles will be published soon.'}</p>)}
      <p className="sr-only" role="status" aria-live="polite">{data ? `${data.guests.length} profiles` : ''}</p>
    </div>
  );
}
