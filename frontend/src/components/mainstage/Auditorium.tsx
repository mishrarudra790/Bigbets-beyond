import { ReactNode } from 'react';
import { assetUrl } from '../../services/api';

/** The built-in auditorium photograph. Its LED screen already shows the default screen text. */
const PHOTO = '/main-stage-auditorium.webp';
const PHOTO_SMALL = '/main-stage-auditorium-900.webp';
export const PHOTO_SCREEN = { title: 'BEYOND 2027', subtitle: 'One Global Stage. Infinite Possibilities.' };

/** The LED screen text, in the screen's own style. */
function ScreenText({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <>
      <p className="stage-screen-title font-display text-[clamp(0.95rem,4.2vw,3.6rem)] font-bold leading-none tracking-[0.12em] text-white">{title}</p>
      {subtitle && <p className="mt-[0.6em] max-w-[92%] font-display text-[clamp(0.45rem,1.35vw,1.15rem)] font-medium uppercase tracking-[0.18em] text-[#e4ecfb]">{subtitle}</p>}
    </>
  );
}

/**
 * The Main Stage auditorium.
 * Built in: the grand auditorium photograph. When the Super Admin changes the screen text, a matching LED panel
 * covers the photo's screen so the new text shows; with the default text the photograph is shown untouched.
 * Uploaded: the Super Admin's own photograph, with the LED screen drawn in front of it.
 */
export default function Auditorium({ background, title, subtitle, children }: { background: string; title: string; subtitle: string; children: ReactNode }) {
  if (!background) {
    const custom = title !== PHOTO_SCREEN.title || subtitle !== PHOTO_SCREEN.subtitle;
    return (
      <div className="relative isolate w-full overflow-hidden">
        <div className="relative mx-auto aspect-[1672/941] w-full max-w-[1920px]">
          <img
            src={PHOTO} srcSet={`${PHOTO_SMALL} 900w, ${PHOTO} 1672w`} sizes="100vw"
            width={1672} height={941} alt="" aria-hidden decoding="async" fetchPriority="low"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {custom && (
            <div className="stage-screen absolute left-[14.5%] top-[24.4%] flex h-[31.4%] w-[71%] flex-col items-center justify-center px-[3%] text-center !rounded-[3%/8%]">
              <ScreenText title={title} subtitle={subtitle} />
            </div>
          )}
          {!custom && <p className="sr-only">{title}. {subtitle}</p>}
          {/* The photograph fades into the page so the guests stand in front of the stage. */}
          <div aria-hidden className="absolute inset-x-0 -bottom-px h-[44%] bg-[linear-gradient(to_bottom,transparent_0%,rgb(var(--c-bg)/0.55)_40%,rgb(var(--c-bg)/0.92)_72%,rgb(var(--c-bg))_90%)]" />
        </div>
        <div className="relative -mt-[24%] sm:-mt-[22%] lg:-mt-[20%]">{children}</div>
      </div>
    );
  }

  return (
    <div className="relative isolate w-full overflow-hidden">
      <img src={assetUrl(background)} alt="" aria-hidden decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-navy/30 via-transparent to-navy" />
      <div className="relative pt-10 sm:pt-14 lg:pt-16">
        <div className="stage-screen-frame mx-auto w-[86%] sm:w-[72%] lg:w-[62%]">
          <div className="stage-screen flex aspect-[3.1/1] flex-col items-center justify-center px-4 text-center sm:aspect-[3.4/1]">
            <ScreenText title={title} subtitle={subtitle} />
          </div>
        </div>
        <div aria-hidden className="mx-auto -mt-1 h-10 w-[70%] rounded-[50%] bg-[radial-gradient(ellipse,rgba(33,90,197,0.35),transparent_70%)] blur-md sm:h-14" />
        {children}
      </div>
    </div>
  );
}
