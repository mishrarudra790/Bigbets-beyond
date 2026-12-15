import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { PARTNERS } from '../../data/partners';
import { useFetch } from '../../hooks/useFetch';
import type { Session, Speaker } from '../../types';
import { day, time } from '../../utils/format';
import { Experience, ExperienceCard, PartnerCard, SessionCard, SessionPerson, SpeakerCard, duration } from '../featured/cards';
import { Alert, Modal, Reveal } from '../ui';

const SHOWN = 3;

const EXPERIENCES: Experience[] = [
  { title: 'Main AI Room', text: 'Watch keynotes, panels and AI presentations live on the central virtual stage.', to: '/virtual-rooms?tab=main', icon: 'M4 5h16v11H4zM9 20h6M12 16v4M8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM15.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z' },
  { title: 'Live Expert Q&A', text: 'Join small tables hosted by experts and put your questions to them directly.', to: '/virtual-rooms?tab=qa', icon: 'M4 5h16v11H9l-5 4V5ZM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .7-1 1.2M12 14.5h0' },
  { title: 'Expert & Investor Interactions', text: 'Exclusive small-group conversations with investors, founders and AI leaders.', to: '/virtual-rooms?tab=experts', icon: 'm12 3 2.6 5.6 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6L3.4 9.3l6-.7L12 3Z' },
  { title: 'Global Networking', text: 'Meet professionals, founders, AI experts and students from anywhere.', to: '/virtual-rooms?tab=networking', icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' },
];

function Category({ id, title, link, children }: { id: string; title: string; link: { to: string; label: string }; children: ReactNode }) {
  return (
    <div className="mt-14 first:mt-0" aria-labelledby={id} role="group">
      <Reveal className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h3 id={id} className="font-display text-xl font-semibold text-white sm:text-2xl">{title}</h3>
        <Link to={link.to} className="py-1 text-sm font-semibold text-neon hover:underline">{link.label} <span aria-hidden>→</span></Link>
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
        <div className="mb-5 aspect-[4/3] rounded-xl bg-white/5" />
        <div className="mb-3 h-5 w-2/3 rounded bg-white/10" />
        <div className="h-4 w-1/2 rounded bg-white/5" />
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
  if (!state.data?.length) return <p className="feature-card px-6 py-10 text-center text-sm text-[#AAB5CC]">{empty}</p>;
  return <ul className={grid}>{children}</ul>;
}

export default function Featured() {
  const speakers = useFetch<Speaker[]>('/speakers');
  const agenda = useFetch<Session[]>('/agenda');
  const [open, setOpen] = useState<Session | null>(null);

  // The agenda does not carry photographs, so they are matched from the speaker list.
  const people = (s: Session): SessionPerson[] => {
    const listed = (speakers.data ?? []).filter((p) => p._id === s.speakerId?._id || p.sessionIds.some((x) => x._id === s._id));
    return listed.length ? listed : s.speakerId ? [s.speakerId] : [];
  };

  return (
    <section id="featured" aria-labelledby="featured-title" className="section relative overflow-hidden bg-[#080D1B]">
      <div aria-hidden className="pointer-events-none absolute -left-40 top-20 h-96 w-96 rounded-full bg-[#7B35FF]/15 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-40 bottom-40 h-96 w-96 rounded-full bg-[#087BFF]/15 blur-3xl" />
      <div className="container-x relative">
        <Reveal className="mx-auto mb-12 max-w-2xl text-center">
          <h2 id="featured-title" className="h-section">FEATURED AT <span className="feature-title">BEYOND</span></h2>
          <p className="mt-4 text-[#AAB5CC] sm:text-lg">Meet the minds, ideas, and experiences shaping the future of AI.</p>
        </Reveal>

        <Category id="featured-speakers" title="Featured Speakers" link={{ to: '/#speakers', label: 'View all speakers' }}>
          <Remote state={speakers} empty="Speakers will be announced soon.">
            {speakers.data?.slice(0, SHOWN).map((s, i) => <SpeakerCard key={s._id} speaker={s} index={i} />)}
          </Remote>
        </Category>

        <Category id="featured-sessions" title="Featured Sessions" link={{ to: '/#agenda', label: 'View all sessions' }}>
          <Remote state={agenda} empty="Sessions will be published soon.">
            {agenda.data?.slice(0, SHOWN).map((s, i) => <SessionCard key={s._id} session={s} speakers={people(s)} index={i} onExplore={() => setOpen(s)} />)}
          </Remote>
        </Category>

        <Category id="featured-experiences" title="Featured Experiences" link={{ to: '/virtual-rooms?tab=main', label: 'View all virtual rooms' }}>
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {EXPERIENCES.map((e, i) => <ExperienceCard key={e.title} item={e} index={i} />)}
          </ul>
        </Category>

        <Category id="featured-partners" title="Partners & Sponsors" link={{ to: '/#contact', label: 'Partner with us' }}>
          {PARTNERS.length ? (
            <ul className={grid}>{PARTNERS.map((p, i) => <PartnerCard key={p.name} partner={p} index={i} />)}</ul>
          ) : (
            <p className="feature-card px-6 py-10 text-center text-sm text-[#AAB5CC]">Partners will be announced soon.</p>
          )}
        </Category>
      </div>

      {open && (
        <Modal title={open.title} onClose={() => setOpen(null)}>
          <p className="text-sm font-semibold uppercase tracking-wider text-neon">{open.category}</p>
          <p className="mt-2 text-sm text-soft">{day(open.startTime)} · {time(open.startTime)} – {time(open.endTime)} IST · {duration(open)}</p>
          <p className="mt-1 text-sm text-soft">{open.roomId ? open.roomId.name : 'Main stage'}</p>
          {open.description && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{open.description}</p>}
          {people(open).length > 0 && (
            <ul className="mt-5 space-y-2">
              {people(open).map((p) => (
                <li key={p._id}><Link className="text-neon underline" to={`/speakers/${p._id}`}>{p.name}</Link></li>
              ))}
            </ul>
          )}
          <Link className="btn-primary mt-6 w-full" to="/#agenda" onClick={() => setOpen(null)}>See the full agenda</Link>
        </Modal>
      )}
    </section>
  );
}
