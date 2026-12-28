import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { assetUrl } from '../../services/api';
import { AdSlot } from '../ads/AdView';
import type { LobbyKey, PublicSection } from './types';

// Brand-coloured backdrops used until the admin uploads a photograph.
const BACKDROP: Record<LobbyKey, string> = {
  stage: 'radial-gradient(ellipse at 50% 0%, rgba(64,132,255,0.18), transparent 60%), radial-gradient(ellipse at 10% 100%, rgba(60,96,190,0.55), transparent 55%), radial-gradient(ellipse at 90% 100%, rgba(120,165,230,0.2), transparent 50%)',
  rooms: 'radial-gradient(ellipse at 0% 0%, rgba(64,132,255,0.16), transparent 60%), radial-gradient(ellipse at 100% 100%, rgba(60,96,190,0.55), transparent 55%)',
  startup: 'radial-gradient(ellipse at 100% 0%, rgba(120,165,230,0.22), transparent 60%), radial-gradient(ellipse at 0% 100%, rgba(60,96,190,0.6), transparent 55%)',
  price: 'linear-gradient(100deg, rgba(64,132,255,0.14), rgba(60,96,190,0.4) 55%, rgba(10,20,48,0.6))',
};
const HEIGHT: Record<LobbyKey, string> = { stage: 'min-h-[19rem] sm:min-h-[24rem]', rooms: 'min-h-[16rem]', startup: 'min-h-[16rem]', price: 'min-h-[12rem]' };

/** External addresses open in a new tab; pages on this site stay in the app. */
export function SmartLink({ to, className, children, ...rest }: { to: string; className: string; children: ReactNode; 'aria-label'?: string; tabIndex?: number }) {
  return /^https:/i.test(to)
    ? <a href={to} target="_blank" rel="noopener noreferrer" className={className} {...rest}>{children}</a>
    : <Link to={to} className={className} {...rest}>{children}</Link>;
}

interface Props {
  kind: LobbyKey;
  section: PublicSection;
  /** Where a visitor goes when the link is for attendees only. */
  gate?: { to: string; label: string };
  preview?: boolean;
  className?: string;
}

/** One lobby area. The whole card, image included, is a single link. */
export default function SectionCard({ kind, section, gate, preview = false, className = '' }: Props) {
  const to = section.locked ? gate?.to ?? '/register' : section.url;
  const label = section.locked ? gate?.label ?? 'Book your seat to join' : section.buttonText;
  const clickable = Boolean(to) && !preview;
  const body = (
    <>
      <span aria-hidden className="absolute inset-0 transition duration-700 group-hover:scale-105 motion-reduce:transform-none" style={{ backgroundImage: BACKDROP[kind] }}>
        {section.image && <img src={assetUrl(section.image)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
      </span>
      <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-slate2 via-slate2/75 to-transparent" />
      {section.status !== 'none' && kind === 'stage' && (
        <span className={`absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider text-white ${section.status === 'live' ? 'bg-red-600' : 'bg-electric'}`}>
          {section.status === 'live' && <span className="h-2 w-2 animate-pulse rounded-full bg-white" />}
          {section.status === 'live' ? 'Live' : 'Upcoming'}
        </span>
      )}
      <span className={`relative z-10 mt-auto flex flex-col gap-3 p-5 pt-14 sm:p-8 sm:pt-16 ${kind === 'stage' ? 'items-center text-center' : 'items-start text-left'}`}>
        <span className={`break-words font-medium tracking-[-0.035em] text-ice ${kind === 'stage' ? 'text-3xl sm:text-5xl' : 'text-3xl sm:text-4xl'}`}>{section.title}</span>
        {section.description && <span className="max-w-2xl break-words text-sm text-soft sm:text-base">{section.description}</span>}
        {(to || preview) && label && <span className="btn-primary mt-1 !rounded-full">{label}<span aria-hidden className="ml-2">{/^https:/i.test(to) ? '↗' : '→'}</span></span>}
      </span>
    </>
  );
  const frame = `group relative isolate flex w-full flex-col overflow-hidden rounded-3xl border border-line/70 bg-slate2 shadow-[var(--shadow-soft)] ${HEIGHT[kind]} ${className}`;
  // The sponsor badge is a link of its own, so it sits beside the card, never inside it.
  const sponsor = preview ? '' : kind === 'rooms' ? 'rooms' : kind === 'startup' ? 'startup-zone' : '';
  const badge = sponsor ? <AdSlot placement={sponsor} className="absolute right-3 top-3 z-20 sm:right-4 sm:top-4" /> : null;
  if (!clickable) return <div className="relative flex"><div className={frame}>{body}</div>{badge}</div>;
  return (
    <div className="relative flex">
    <SmartLink to={to} aria-label={`${section.title}: ${label}`} className={`${frame} transition duration-300 hover:-translate-y-1 hover:border-neon/60 hover:shadow-[var(--shadow-lift)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-neon motion-reduce:transform-none`}>
      {body}
    </SmartLink>
    {badge}
    </div>
  );
}
