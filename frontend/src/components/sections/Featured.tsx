import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../../hooks/useFetch';
import type { Speaker } from '../../types';
import ExperienceGrid from '../ExperienceGrid';
import { PartnerCard, SpeakerCard } from '../featured/cards';
import { Alert, Reveal } from '../ui';
import { useEvent } from '../../context/EventContext';

const SHOWN = 3;

function Category({ id, title, link, children }: { id: string; title: string; link: { to: string; label: string }; children: ReactNode }) {
  return (
    <div className="mt-14 first:mt-0" aria-labelledby={id} role="group">
      <Reveal className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h3 id={id} className="font-display text-xl font-semibold text-ice sm:text-2xl">{title}</h3>
        <Link to={link.to} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-neon hover:underline sm:min-h-0 sm:py-1">{link.label} <span aria-hidden>→</span></Link>
      </Reveal>
      {children}
    </div>
  );
}

const grid = 'grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3';

const Skeleton = () => (
  <ul className={grid} role="status" aria-label="Loading">
    {Array.from({ length: SHOWN }, (_, i) => (
      <li key={i} className={`feature-card animate-pulse p-6 motion-reduce:animate-none ${i === 2 ? 'hidden lg:block' : ''}`}>
        <div className="mb-5 aspect-[4/3] rounded-xl bg-ice/[0.04]" />
        <div className="mb-3 h-5 w-2/3 rounded bg-ice/[0.07]" />
        <div className="h-4 w-1/2 rounded bg-ice/[0.04]" />
      </li>
    ))}
  </ul>
);

/** Loading, error and empty states for a list that comes from the API. */
function Remote({ state, empty, children }: { state: { loading: boolean; error: string; reload: () => unknown; data: unknown[] | null }; empty: string; children: ReactNode }) {
  if (state.error) {
    return <Alert>{state.error} <button type="button" className="ml-2 underline" onClick={() => state.reload()}>Retry</button></Alert>;
  }
  if (state.loading && !state.data) return <Skeleton />;
  if (!state.data?.length) return <p className="feature-card px-6 py-10 text-center text-sm text-soft">{empty}</p>;
  return <ul className={grid}>{children}</ul>;
}

export default function Featured() {
  const partners = useEvent().event?.partners ?? [];
  const speakers = useFetch<Speaker[]>('/speakers');

  return (
    <section id="featured" aria-labelledby="featured-title" className="section section-alt relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -left-40 top-20 hidden h-96 w-96 sm:block rounded-full bg-neon/[0.05] blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-40 bottom-40 hidden h-96 w-96 sm:block rounded-full bg-line/30 blur-3xl" />
      <div className="container-x relative">
        <Reveal className="mx-auto mb-12 max-w-2xl text-center">
          <h2 id="featured-title" className="h-section">FEATURED AT <span className="feature-title">BEYOND</span></h2>
          <p className="mt-4 text-soft sm:text-lg">Meet the minds, ideas, and experiences shaping the future of AI.</p>
        </Reveal>

        <Category id="featured-speakers" title="Elite Guests & Speakers" link={{ to: '/#speakers', label: 'View all guests' }}>
          <Remote state={speakers} empty="Speakers will be announced soon.">
            {speakers.data?.slice(0, SHOWN).map((s, i) => <SpeakerCard key={s._id} speaker={s} index={i} />)}
          </Remote>
        </Category>

        <Category id="featured-experiences" title="Summit Experiences" link={{ to: '/virtual-rooms', label: 'View all virtual rooms' }}>
          <ExperienceGrid />
        </Category>

        <Category id="featured-partners" title="Partners & Sponsors" link={{ to: '/#contact', label: 'Partner with us' }}>
          {partners.length ? (
            <ul className={grid}>{partners.map((p, i) => <PartnerCard key={`${p.name}-${i}`} partner={p} index={i} />)}</ul>
          ) : (
            <p className="feature-card px-6 py-10 text-center text-sm text-soft">Partners will be announced soon.</p>
          )}
        </Category>
      </div>

    </section>
  );
}
