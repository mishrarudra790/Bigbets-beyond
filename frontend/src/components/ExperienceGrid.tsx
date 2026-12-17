import { useState } from 'react';
import { assetUrl, get } from '../services/api';
import { AccessBadge, ExperienceCardData, ICON_PATHS, useOpenSection } from './experience';
import { Alert } from './ui';
import { usePoll } from './virtual/shared';

/** The six summit experiences, as the Super Admin has set them up. */
export default function ExperienceGrid() {
  const [cards, setCards] = useState<ExperienceCardData[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { open, busy, error, popup } = useOpenSection();
  usePoll(() => get<ExperienceCardData[]>('/experience').then((c) => { setCards(c); setFailed(false); }, () => setFailed(true)), 30_000);

  if (!cards) return failed ? <Alert>The experiences could not be loaded. Please refresh the page.</Alert> : <p role="status" className="py-8 text-center text-soft">Loading experiences…</p>;
  if (!cards.length) return <p className="feature-card px-6 py-10 text-center text-sm text-[#AAB5CC]">Experiences will be announced soon.</p>;
  return (
    <>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <ul className="grid auto-rows-fr grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.key} className="flex">
            <article className={`feature-card group relative flex w-full flex-col overflow-hidden p-5 sm:p-6 ${c.state === 'live' ? '' : 'opacity-80'}`}>
              {c.image && (
                <>
                  <img src={assetUrl(c.image)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-35 transition duration-500 group-hover:scale-105 motion-reduce:transform-none" />
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#080D1B] via-[#080D1B]/80 to-[#080D1B]/30" />
                </>
              )}
              <div className="relative flex items-start justify-between gap-3">
                <span className="inline-flex rounded-2xl bg-gradient-to-br from-[#7B35FF] to-[#087BFF] p-3 text-white shadow-[0_10px_28px_-10px_#7B35FF] transition duration-300 group-hover:scale-110">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden><path d={ICON_PATHS[c.icon] ?? ICON_PATHS.star} /></svg>
                </span>
                <AccessBadge access={c.access} state={c.state} />
              </div>
              <h4 className="relative mt-5 font-display text-lg font-semibold text-white">{c.title}</h4>
              <p className="relative mt-2 text-sm text-[#AAB5CC]">{c.description}</p>
              <div className="mt-auto pt-5">
                {/* Stretched over the card, so a click anywhere on it does the same thing. */}
                <button type="button" disabled={busy === c.key} onClick={() => open(c.key)} aria-label={`${c.buttonText}: ${c.title}`} className="btn-ghost w-full after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl">
                  {busy === c.key ? 'Checking…' : c.buttonText}
                </button>
              </div>
            </article>
          </li>
        ))}
      </ul>
      {popup}
    </>
  );
}
