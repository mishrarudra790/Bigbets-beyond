import { ReactNode, useEffect, useRef, useState } from 'react';
import { assetUrl } from '../../services/api';
import { AdEvent, AdItem, useAdSlot, useAds } from './AdsProvider';

export type AdKind = 'logos' | 'vertical' | 'banner' | 'badge' | 'inline';
export const PLACEMENT_KIND: Record<string, AdKind> = {
  presenting: 'logos', partners: 'logos', footer: 'logos', 'stage-left': 'vertical', 'stage-right': 'vertical', banner: 'banner',
  rooms: 'badge', 'startup-zone': 'badge', 'small-room': 'badge', 'guest-rooms': 'inline', 'startup-fair': 'inline', 'session-break': 'inline', awards: 'inline', agenda: 'inline', booking: 'inline',
};
export const BADGE_LABEL: Record<string, string> = { rooms: 'Powered by', 'startup-zone': 'In Partnership with', 'small-room': 'Sponsored by' };

type Track = (adId: string, type: AdEvent) => void;
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useInView(ref: React.RefObject<Element>) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return setSeen(true);
    const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting && document.visibilityState === 'visible'), { threshold: 0.4 });
    o.observe(el);
    return () => o.disconnect();
  }, [ref]);
  return seen;
}

/** Which ad of a list is showing. Moves on after its own duration (or the placement's), or when its video ends. */
function useRotation(ads: AdItem[], rotationSec: number, paused: boolean) {
  const [index, setIndex] = useState(0);
  const n = ads.length;
  const current = ads[index % n] ?? ads[0];
  useEffect(() => { if (index >= n) setIndex(0); }, [n, index]);
  useEffect(() => {
    if (n < 2 || paused || reduced() || current.video) return;
    const sec = Math.max(2, current.durationSec || rotationSec || 8);
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % n), sec * 1000);
    return () => window.clearTimeout(id);
  }, [index, n, paused, current, rotationSec]);
  // A video that cannot play must not hold the slot for ever.
  useEffect(() => {
    if (n < 2 || paused || !current.video) return;
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % n), 90_000);
    return () => window.clearTimeout(id);
  }, [index, n, paused, current]);
  return { current, index: index % n, setIndex, next: () => setIndex((i) => (i + 1) % n) };
}

/** Counts an impression each time an ad is on screen. Nothing is counted while previewing in the admin. */
function useImpression(adId: string | undefined, visible: boolean, track: Track, preview: boolean) {
  useEffect(() => { if (adId && visible && !preview) track(adId, 'impression'); }, [adId, visible]); // eslint-disable-line react-hooks/exhaustive-deps
}

function AdLink({ ad, track, preview, className, children, label }: { ad: AdItem; track: Track; preview: boolean; className?: string; children: ReactNode; label?: string }) {
  if (!ad.linkUrl) return <div className={className}>{children}</div>;
  return (
    <a href={ad.linkUrl} target="_blank" rel="noopener noreferrer sponsored" aria-label={label ?? `${ad.sponsor.name}${ad.title ? `: ${ad.title}` : ''} (opens in a new tab)`}
      className={className} onClick={(e) => { if (preview) e.preventDefault(); else track(ad.id, 'click'); }}>
      {children}
    </a>
  );
}

/** YouTube and Vimeo links become privacy-friendly embeds. Anything else is not embedded. */
function embedUrl(u: string, autoplay: boolean, muted: boolean) {
  const yt = /(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,20})/.exec(u);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=${autoplay ? 1 : 0}&mute=${muted ? 1 : 0}&playsinline=1&rel=0&modestbranding=1`;
  const vm = /vimeo\.com\/(?:video\/)?(\d+)/.exec(u);
  return vm ? `https://player.vimeo.com/video/${vm[1]}?autoplay=${autoplay ? 1 : 0}&muted=${muted ? 1 : 0}&playsinline=1` : '';
}

function Creative({ ad, track, preview, single, onEnded, fill }: { ad: AdItem; track: Track; preview: boolean; single: boolean; onEnded: () => void; fill: boolean }) {
  // A tall side advertisement is shown whole on black, never cropped.
  const fit = fill ? 'absolute inset-0 h-full w-full object-contain' : 'block h-auto w-full';
  if (ad.video && /^https:/i.test(ad.video)) {
    // An external video plays in its own frame, so its views and completions cannot be measured; the impression still is.
    const src = embedUrl(ad.video, ad.autoplay !== false, ad.muted !== false);
    if (src) {
      return <iframe src={src} title={ad.title || `${ad.sponsor.name} video advertisement`} loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen className={fill ? 'absolute inset-0 h-full w-full border-0' : 'block aspect-video max-h-[24rem] w-full border-0'} />;
    }
  }
  if (ad.video) {
    const autoplay = ad.autoplay !== false;
    const muted = ad.muted !== false;
    return (
      <video src={assetUrl(ad.video)} poster={ad.thumbnail || ad.image ? assetUrl(ad.thumbnail || ad.image) : undefined} muted={muted} playsInline autoPlay={autoplay} controls={!autoplay || !muted} loop={single} preload="metadata" aria-label={ad.title || `${ad.sponsor.name} video advertisement`}
        className={fit} onPlay={() => !preview && track(ad.id, 'video_start')} onEnded={() => { if (!preview) track(ad.id, 'video_complete'); onEnded(); }} onError={onEnded} />
    );
  }
  return (
    <picture>
      {ad.mobileImage && <source media="(max-width: 639px)" srcSet={assetUrl(ad.mobileImage)} />}
      <img src={assetUrl(ad.image)} alt={ad.title || `${ad.sponsor.name} advertisement`} loading="lazy" decoding="async" className={fit} draggable={false} />
    </picture>
  );
}

const Tag = () => <span className="rounded-full bg-slate2/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-soft shadow-sm">Sponsored</span>;

const Logo = ({ ad, className = 'h-9' }: { ad: AdItem; className?: string }) =>
  ad.sponsor.logo ? <img src={assetUrl(ad.sponsor.logo)} alt={ad.sponsor.name} loading="lazy" decoding="async" className={`w-auto max-w-full object-contain ${className}`} /> : <span className="font-display text-base font-bold text-ice">{ad.sponsor.name}</span>;

function Dots({ n, index, onPick, paused, onPause }: { n: number; index: number; onPick: (i: number) => void; paused: boolean; onPause: () => void }) {
  if (n < 2) return null;
  return (
    <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1 rounded-full bg-slate2/90 px-1.5 py-0.5 shadow-sm">
      {Array.from({ length: n }, (_, i) => (
        <button key={i} type="button" aria-label={`Show advertisement ${i + 1}`} aria-current={i === index} onClick={() => onPick(i)} className="flex h-5 w-4 items-center justify-center">
          <span className={`block rounded-full ${i === index ? 'h-2 w-2 bg-electric' : 'h-1.5 w-1.5 bg-ice/30'}`} />
        </button>
      ))}
      {!reduced() && (
        <button type="button" aria-pressed={paused} aria-label={paused ? 'Play advertisements' : 'Pause advertisements'} onClick={onPause} className="flex h-5 w-5 items-center justify-center text-ice">
          {paused ? <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg> : <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>}
        </button>
      )}
    </div>
  );
}

/** Tall advertisement that fills the height of the box it is in. */
function Vertical({ ads, rotationSec, track, preview }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const visible = useInView(box);
  const [hold, setHold] = useState(false);
  const [paused, setPaused] = useState(false);
  const { current: ad, index, setIndex, next } = useRotation(ads, rotationSec, paused || hold);
  useImpression(ad.id, visible, track, preview);
  const media = Boolean(ad.image || ad.video);
  return (
    <div ref={box} className={`relative h-full min-h-[18rem] overflow-hidden rounded-2xl border border-line/70 shadow-[var(--shadow-soft)] ${ads.some((a) => a.image || a.video) ? 'bg-black' : 'bg-slate2'}`} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div key={ad.id} className="ad-fade absolute inset-0">
        <AdLink ad={ad} track={track} preview={preview} className="absolute inset-0 block">
          {media ? <Creative ad={ad} track={track} preview={preview} single={ads.length === 1} onEnded={next} fill /> : null}
          {(!media || ad.title || ad.buttonText) && (
            <span className={`absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 text-center ${media ? 'bg-gradient-to-t from-[#0d1c36]/90 via-[#0d1c36]/60 to-transparent pt-12 text-white' : 'inset-y-0 justify-center text-ice'}`}>
              {!media && <Logo ad={ad} className="h-14" />}
              {ad.title && <span className="font-display text-base font-semibold leading-snug">{ad.title}</span>}
              {ad.description && !media && <span className="text-xs text-soft">{ad.description}</span>}
              {ad.buttonText && <span className="rounded-full bg-electric px-4 py-1.5 text-xs font-semibold text-white">{ad.buttonText}</span>}
            </span>
          )}
        </AdLink>
      </div>
      <span className="absolute left-2 top-2 z-10"><Tag /></span>
      <Dots n={ads.length} index={index} onPick={setIndex} paused={paused} onPause={() => setPaused((p) => !p)} />
    </div>
  );
}

/** Wide advertisement: a banner image, GIF or video, or a card with the sponsor's logo, message and button. */
function Wide({ ads, rotationSec, track, preview, compact = false }: Props & { compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const visible = useInView(box);
  const [hold, setHold] = useState(false);
  const [paused, setPaused] = useState(false);
  const { current: ad, index, setIndex, next } = useRotation(ads, rotationSec, paused || hold);
  useImpression(ad.id, visible, track, preview);
  const media = Boolean(ad.image || ad.video);
  return (
    <div ref={box} className="relative overflow-hidden rounded-2xl border border-line/70 bg-slate2 shadow-[var(--shadow-soft)]" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div key={ad.id} className="ad-fade">
        <AdLink ad={ad} track={track} preview={preview} className="relative block">
          {media ? (
            <>
              <Creative ad={ad} track={track} preview={preview} single={ads.length === 1} onEnded={next} fill={false} />
              {ad.title && (
                <span className="absolute inset-0 flex items-center gap-3 bg-gradient-to-r from-[#0d1c36]/85 via-[#0d1c36]/45 to-transparent p-3 text-white sm:gap-5 sm:p-5">
                  <span className="min-w-0 max-w-[62%]">
                    <span className="block truncate font-display text-sm font-semibold sm:text-xl">{ad.title}</span>
                    {ad.description && <span className="mt-0.5 hidden text-sm text-white/85 sm:line-clamp-2">{ad.description}</span>}
                  </span>
                  {ad.buttonText && <span className="shrink-0 rounded-full bg-electric px-3 py-1.5 text-xs font-semibold sm:px-5 sm:text-sm">{ad.buttonText}</span>}
                </span>
              )}
            </>
          ) : (
            <span className={`flex flex-col items-center gap-3 px-5 text-center sm:flex-row sm:text-left ${compact ? 'py-4' : 'py-5 sm:py-6'}`}>
              <span className="flex h-14 w-36 shrink-0 items-center justify-center"><Logo ad={ad} className="h-12" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-semibold text-ice sm:text-xl">{ad.title || ad.sponsor.name}</span>
                {ad.description && <span className="mt-1 block text-sm text-soft">{ad.description}</span>}
              </span>
              {ad.buttonText && <span className="btn-primary shrink-0 !rounded-full">{ad.buttonText}</span>}
            </span>
          )}
        </AdLink>
      </div>
      <span className="absolute left-2 top-2 z-10"><Tag /></span>
      <Dots n={ads.length} index={index} onPick={setIndex} paused={paused} onPause={() => setPaused((p) => !p)} />
    </div>
  );
}

/** "Powered by [logo]": a small clickable sponsor badge. */
function Badge({ ads, rotationSec, track, preview, label }: Props & { label: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const visible = useInView(box);
  const { current: ad } = useRotation(ads, rotationSec, false);
  useImpression(ad.id, visible, track, preview);
  return (
    <span ref={box} className="inline-flex">
      <AdLink ad={ad} track={track} preview={preview} className="ad-fade inline-flex items-center gap-2 rounded-full border border-line/80 bg-slate2/95 py-1.5 pl-3 pr-3.5 shadow-[var(--shadow-soft)]" label={`${ad.title || label} ${ad.sponsor.name} (opens in a new tab)`}>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-soft">{ad.title || label}</span>
        <Logo ad={ad} className="h-6" />
      </AdLink>
    </span>
  );
}

/** Sponsor logos in a row with thin separators. When there are more than fit, the next group fades in. */
function Logos({ ads, rotationSec, track, preview }: Props) {
  const box = useRef<HTMLUListElement>(null);
  const visible = useInView(box);
  const [per, setPer] = useState(5);
  useEffect(() => {
    const read = () => setPer(window.matchMedia('(min-width: 1024px)').matches ? 5 : window.matchMedia('(min-width: 640px)').matches ? 3 : 2);
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  const [page, setPage] = useState(0);
  const pages = Math.ceil(ads.length / per);
  useEffect(() => { if (page >= pages) setPage(0); }, [page, pages]);
  useEffect(() => {
    if (pages < 2 || reduced()) return;
    const id = window.setInterval(() => setPage((p) => (p + 1) % pages), Math.max(3, rotationSec) * 1000);
    return () => window.clearInterval(id);
  }, [pages, rotationSec]);
  // Fill a short last group from the start so the row never looks half empty.
  const shown = pages < 2 ? ads : Array.from({ length: per }, (_, i) => ads[(page * per + i) % ads.length]);
  const key = shown.map((a) => a.id).join();
  useEffect(() => { if (visible && !preview) shown.forEach((a) => track(a.id, 'impression')); }, [key, visible]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ul ref={box} key={key} className="ad-fade flex flex-wrap items-stretch justify-center divide-line/80 sm:flex-nowrap sm:divide-x">
      {shown.map((ad, i) => (
        <li key={`${ad.id}-${i}`} className="flex min-w-0 basis-1/2 items-center justify-center px-3 py-2 sm:basis-0 sm:flex-1 sm:px-6">
          <AdLink ad={ad} track={track} preview={preview} className="flex h-14 w-full items-center justify-center transition hover:scale-[1.04] sm:h-16" label={`${ad.sponsor.name} (opens in a new tab)`}>
            <Logo ad={ad} className="max-h-12 sm:max-h-14" />
          </AdLink>
        </li>
      ))}
    </ul>
  );
}

interface Props { ads: AdItem[]; rotationSec: number; track: Track; preview: boolean }

/** Draws a list of ads the way its placement shows them. Used by the website and by the admin's preview. */
export function AdRenderer({ placement, ads, rotationSec, preview = false, track, ...rest }: { placement: string; ads: AdItem[]; rotationSec: number; preview?: boolean; track?: Track; label?: string }) {
  const ctx = useAds();
  const t: Track = preview ? () => undefined : track ?? ctx.track;
  if (!ads.length) return null;
  const kind = PLACEMENT_KIND[placement] ?? 'inline';
  const props = { ads, rotationSec, track: t, preview };
  if (kind === 'vertical') return <Vertical {...props} />;
  if (kind === 'banner') return <Wide {...props} />;
  if (kind === 'inline') return <Wide {...props} compact />;
  if (kind === 'badge') return <Badge {...props} label={rest.label ?? BADGE_LABEL[placement] ?? 'Sponsored by'} />;
  return <Logos {...props} />;
}

/** A placement on the website. Renders nothing when there is no live advertisement for it. */
export function AdSlot({ placement, targetId, className = '', label }: { placement: string; targetId?: string | null; className?: string; label?: string }) {
  const slot = useAdSlot(placement, targetId);
  if (!slot) return null;
  return <div className={className}><AdRenderer placement={placement} ads={slot.ads} rotationSec={slot.rotationSec} label={label} /></div>;
}

/** A titled row of logos (Presenting & Diamond Partners, Official Partners). Hidden when no sponsor is active. */
export function LogoSection({ placement, title, id }: { placement: string; title: string; id?: string }) {
  const slot = useAdSlot(placement);
  if (!slot) return null;
  return (
    <section id={id} aria-label={title} className="border-t border-line/60 py-7 sm:py-9">
      <div className="container-x">
        <div className="mb-4 flex items-center gap-4">
          <span aria-hidden className="h-px flex-1 bg-line/80" />
          <h2 className="text-center font-display text-xs font-bold uppercase tracking-[0.26em] text-electric sm:text-sm">{title}</h2>
          <span aria-hidden className="h-px flex-1 bg-line/80" />
        </div>
        <AdRenderer placement={placement} ads={slot.ads} rotationSec={slot.rotationSec} />
      </div>
    </section>
  );
}
