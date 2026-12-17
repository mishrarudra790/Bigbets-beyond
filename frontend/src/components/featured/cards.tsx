import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { assetUrl } from '../../services/api';
import type { Session, Speaker, Partner } from '../../types';
import { initials, shortDay, time, useZone, zoneName } from '../../utils/format';
import { Reveal } from '../ui';

const Icon = ({ d, className = 'h-4 w-4' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d={d} />
  </svg>
);
const PIN = 'M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z';
const CLOCK = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2';
const CALENDAR = 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM4 10h16M8 3v4M16 3v4';

/** Shared shell: one list item, equal height, entrance animation and hover glow. */
export const FeatureCard = ({ children, index = 0, className = '' }: { children: ReactNode; index?: number; className?: string }) => (
  <li className="flex">
    <Reveal delay={(index % 4) * 0.07} className="flex w-full">
      <article className={`feature-card group flex w-full flex-col overflow-hidden ${className}`}>{children}</article>
    </Reveal>
  </li>
);

/** Fills its box; falls back to initials when there is no image or it fails to load. */
function Picture({ src, name, className = '' }: { src?: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img src={assetUrl(src)} alt={name} loading="lazy" decoding="async" width={640} height={480} onError={() => setFailed(true)} className={`h-full w-full object-cover ${className}`} />
  ) : (
    <span role="img" aria-label={name} className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-[#7B35FF]/45 to-[#087BFF]/20 font-display font-semibold text-neon ${className}`}>
      {initials(name)}
    </span>
  );
}

export function SpeakerCard({ speaker, index }: { speaker: Speaker; index: number }) {
  const topic = speaker.sessionIds[0]?.title;
  return (
    <FeatureCard index={index}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <Picture src={speaker.image} name={speaker.name} className="text-5xl transition duration-500 group-hover:scale-105" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#111A30] to-transparent" />
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h4 className="min-w-0 break-words font-display text-xl font-semibold text-white">{speaker.name}</h4>
          {speaker.linkedin && (
            <a href={speaker.linkedin} target="_blank" rel="noopener noreferrer" aria-label={`${speaker.name} on LinkedIn (opens in a new tab)`}
              className="-mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 text-[#AAB5CC] transition hover:border-neon hover:text-neon">
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.5h4V21H3V9.5Zm6.5 0h3.8v1.6h.1c.5-.9 1.8-1.9 3.7-1.9 4 0 4.7 2.6 4.7 6V21h-4v-5.1c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7V21h-4V9.5Z" /></svg>
            </a>
          )}
        </div>
        <p className="text-sm text-[#AAB5CC]">{speaker.designation}</p>
        <p className="mt-1 text-sm font-semibold text-neon">{speaker.organization}</p>
        {topic && (
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#AAB5CC]">Session</p>
            <p className="mt-1 line-clamp-2 text-sm text-white">{topic}</p>
          </div>
        )}
        <div className="mt-auto pt-5">
          <p className="mb-4 flex items-center gap-1.5 text-sm text-[#AAB5CC]"><Icon d={PIN} />{speaker.country}</p>
          <Link to={`/speakers/${speaker._id}`} className="btn-primary w-full" aria-label={`View profile of ${speaker.name}`}>View Profile</Link>
        </div>
      </div>
    </FeatureCard>
  );
}

export const minutes = (s: Session) => Math.round((new Date(s.endTime).getTime() - new Date(s.startTime).getTime()) / 60000);
export const duration = (s: Session) => {
  const m = minutes(s);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};

export interface SessionPerson { _id: string; name: string; image?: string }

export function SessionCard({ session, speakers, index, onExplore }: { session: Session; speakers: SessionPerson[]; index: number; onExplore: () => void }) {
  useZone();
  return (
    <FeatureCard index={index}>
      <div aria-hidden className="feature-bar h-1" />
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <p className="self-start rounded-full border border-[#7B35FF]/50 bg-[#7B35FF]/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white">{session.category}</p>
        <h4 className="mt-4 line-clamp-2 break-words font-display text-xl font-semibold text-white">{session.title}</h4>
        {session.description && <p className="mt-2 line-clamp-3 text-sm text-[#AAB5CC]">{session.description}</p>}
        <div className="mt-auto pt-5">
          {speakers.length > 0 && (
            <div className="mb-4 flex items-center gap-3">
              <div className="flex -space-x-2">
                {speakers.map((p) => (
                  <span key={p._id} className="h-10 w-10 overflow-hidden rounded-full border-2 border-[#111A30]"><Picture src={p.image} name={p.name} className="text-xs" /></span>
                ))}
              </div>
              <p className="min-w-0 truncate text-sm text-white">{speakers.map((p) => p.name).join(', ')}</p>
            </div>
          )}
          <dl className="mb-4 space-y-1.5 border-t border-white/10 pt-4 text-sm text-[#AAB5CC]">
            <div className="flex items-center gap-2">
              <dt><Icon d={CALENDAR} /><span className="sr-only">Date and time</span></dt>
              <dd><time dateTime={session.startTime}>{shortDay(session.startTime)} · {time(session.startTime)} {zoneName(session.startTime)}</time></dd>
            </div>
            <div className="flex items-center gap-2">
              <dt><Icon d={CLOCK} /><span className="sr-only">Duration</span></dt>
              <dd>{duration(session)}</dd>
            </div>
          </dl>
          <button type="button" className="btn-ghost w-full" onClick={onExplore} aria-label={`Explore session: ${session.title}`}>Explore Session</button>
        </div>
      </div>
    </FeatureCard>
  );
}

export interface Experience { title: string; text: string; to: string; icon: string }

export function ExperienceCard({ item, index }: { item: Experience; index: number }) {
  return (
    <FeatureCard index={index} className="relative items-start p-5 sm:p-6">
      <span className="mb-5 inline-flex rounded-2xl bg-gradient-to-br from-[#7B35FF] to-[#087BFF] p-3 text-white shadow-[0_10px_28px_-10px_#7B35FF] transition duration-300 group-hover:scale-110">
        <Icon d={item.icon} className="h-6 w-6" />
      </span>
      <h4 className="font-display text-lg font-semibold text-white">{item.title}</h4>
      <p className="mt-2 text-sm text-[#AAB5CC]">{item.text}</p>
      <div className="mt-auto w-full pt-5">
        <Link to={item.to} className="btn-ghost w-full after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl" aria-label={`Explore experience: ${item.title}`}>Explore Experience</Link>
      </div>
    </FeatureCard>
  );
}

export function PartnerCard({ partner, index }: { partner: Partner; index: number }) {
  return (
    <FeatureCard index={index} className="p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <span className={`h-16 w-16 shrink-0 overflow-hidden rounded-2xl ${partner.logo ? 'bg-white p-2' : ''}`}>
          <Picture src={partner.logo} name={partner.name} className="!object-contain text-xl" />
        </span>
        <div className="min-w-0">
          <h4 className="break-words font-display text-lg font-semibold text-white">{partner.name}</h4>
          <p className="text-xs font-semibold uppercase tracking-wider text-neon">{partner.category}</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-[#AAB5CC]">{partner.description}</p>
      {partner.website && (
        <div className="mt-auto pt-4">
          {/* Stretched over the card, so a click anywhere on it opens the company's page. */}
          <a href={partner.website} target="_blank" rel="noopener noreferrer" aria-label={`Visit ${partner.name} website (opens in a new tab)`} className="text-sm font-semibold text-neon underline underline-offset-4 after:absolute after:inset-0 after:content-['']">Visit website ↗</a>
        </div>
      )}
    </FeatureCard>
  );
}
