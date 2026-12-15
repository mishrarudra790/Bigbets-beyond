import { Link } from 'react-router-dom';
import { assetUrl } from '../../services/api';
import { StatusPill, useJoinGate } from './shared';

export interface BannerData { image: string; status: 'upcoming' | 'live' | 'completed'; playIcon: boolean; newTab: boolean; buttonText: string; linkable: boolean; link: string }

const Play = () => (
  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 shadow-[0_0_40px_rgba(0,217,255,0.45)] ring-1 ring-white/40 backdrop-blur-sm transition duration-300 group-hover:scale-110 sm:h-20 sm:w-20">
    <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 fill-white sm:h-9 sm:w-9" aria-hidden><path d="M8 5v14l11-7z" /></svg>
  </span>
);

const FRAME = 'group relative block aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black';

/**
 * The Main Stage banner. The whole image is the link to the external live platform.
 * `preview` shows it exactly as attendees would see it, without following the link.
 */
export default function StageBanner({ banner, signedIn, preview = false }: { banner: BannerData; signedIn: boolean; preview?: boolean }) {
  const gate = useJoinGate();
  const img = <img src={assetUrl(banner.image)} alt="Main AI Stage" className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />;
  const badge = <span className="absolute left-3 top-3 z-10"><StatusPill value={banner.status} /></span>;
  const overlay = (label: string, withPlay: boolean) => (
    <span className="absolute inset-0 z-10 flex flex-col items-center justify-end gap-3 bg-gradient-to-t from-black/70 via-black/10 to-transparent p-4 pb-5 opacity-90 transition duration-300 group-hover:from-black/80 group-hover:opacity-100 sm:p-6">
      {withPlay && <span className="pointer-events-none absolute inset-0 flex items-center justify-center"><Play /></span>}
      <span className="relative rounded-full bg-gradient-to-r from-purple2 to-electric px-5 py-2.5 text-sm font-semibold text-white shadow-[0_10px_30px_-10px_rgba(123,44,255,0.9)] transition group-hover:shadow-[0_10px_34px_-6px_rgba(0,217,255,0.7)] sm:text-base">{label}</span>
    </span>
  );

  // Clickable for confirmed attendees once the organiser has switched the link on.
  if (banner.linkable && banner.link) {
    return (
      <a href={banner.link} {...(banner.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : { rel: 'noopener noreferrer' })} onClick={preview ? (e) => e.preventDefault() : undefined}
        className={`${FRAME} cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon`} aria-label={`${banner.buttonText}${banner.newTab ? ' (opens in a new tab)' : ''}`}>
        {img}{badge}{overlay(banner.buttonText, banner.playIcon)}
      </a>
    );
  }
  // The link is on, but this visitor has not logged in with a confirmed booking.
  if (banner.linkable && !signedIn) {
    return (
      <Link to={gate.to} className={`${FRAME} cursor-pointer`} aria-label={`${gate.label} the live session`}>
        {img}{badge}{overlay(gate.label, false)}
      </Link>
    );
  }
  // An image with no active link is shown as it is.
  return (
    <div>
      <div className={FRAME}>{img}{badge}</div>
      {banner.status === 'upcoming' && <p className="mt-2 text-sm text-soft">Access opens when the organisers publish the live link.</p>}
    </div>
  );
}
