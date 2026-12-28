import { motion } from 'framer-motion';
import { ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useEvent } from '../../context/EventContext';
import { useShows } from '../../context/SiteContext';
import { day, localZone, now, timeRange, useZone } from '../../utils/format';
import TimeZoneSelect from '../TimeZoneSelect';
import Globe from '../Globe';

/** `live` and `over` replace the summit's own words for another event. */
export function Countdown({ to, end, label, live, over = 'The summit has concluded' }: { to: string; end: string; label: string; live?: ReactNode; over?: string }) {
  const [current, setCurrent] = useState(now);
  useEffect(() => {
    setCurrent(now());
    const t = setInterval(() => setCurrent(now()), 500);
    return () => clearInterval(t);
  }, [to]);
  const left = new Date(to).getTime() - current;
  if (left <= 0) {
    if (current >= new Date(end).getTime()) return <p className="text-center font-display text-xl text-neon">{over}</p>;
    if (live) return <>{live}</>;
    return (
      <div role="status" className="glass mx-auto max-w-3xl px-4 py-8 text-center">
        <p className="font-display text-2xl font-bold uppercase text-gradient sm:text-4xl">Beyond is now live</p>
        <Link to="/virtual-rooms" className="btn-primary mt-5 sm:px-10">Join Event</Link>
      </div>
    );
  }
  const seconds = Math.ceil(left / 1000);
  const parts = [
    ['Days', Math.floor(seconds / 86400)],
    ['Hours', Math.floor(seconds / 3600) % 24],
    ['Minutes', Math.floor(seconds / 60) % 60],
    ['Seconds', seconds % 60],
  ] as const;
  // A compact bar: the label, then the four units with thin separators.
  return (
    <div role="timer" aria-label={live ? 'Time until the event' : 'Time until the summit'} className="mx-auto flex max-w-4xl flex-col items-stretch overflow-hidden rounded-2xl border border-line/80 bg-slate2 shadow-[var(--shadow-soft)] sm:flex-row">
      <p className="flex items-center justify-center bg-ice/[0.04] px-5 py-3 text-center font-display text-xs font-bold uppercase tracking-[0.18em] text-electric sm:w-[38%] sm:justify-start sm:text-left sm:text-[13px]">{label}</p>
      <div className="grid flex-1 grid-cols-4 divide-x divide-line/70 border-t border-line/70 sm:border-l sm:border-t-0">
        {parts.map(([name, value]) => (
          <div key={name} className="px-1 py-2.5 text-center sm:py-3">
            <div className="font-display text-2xl font-bold tabular-nums leading-none text-ice sm:text-3xl">{String(value).padStart(2, '0')}</div>
            <div className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-soft sm:text-[11px] sm:tracking-[0.16em]">{name}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Fixed positions: [left %, top %, delay s]
const PARTICLES = [[6, 18, 0], [18, 70, 2.5], [31, 8, 4], [44, 88, 1], [62, 12, 3], [78, 80, 5], [90, 30, 1.5], [95, 62, 3.5], [12, 44, 6], [70, 48, 0.5]];

/** Rotating globe with orbit rings and the lotus emblem. */
export function Visual({ animated }: { animated: boolean }) {
  if (!animated) {
    return (
      <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[19rem] sm:max-w-[26rem] lg:max-w-[32rem]">
        <div className="absolute inset-[6%] rounded-full bg-[radial-gradient(circle_at_50%_45%,#1b1a4a,#111536_55%,#0a0e22)] shadow-[0_24px_60px_-20px_rgba(22,50,92,0.55)]" />
        <img src="/logo-mark.webp" alt="" width={320} height={206} {...{ fetchpriority: 'high' }} decoding="async" className="absolute left-1/2 top-1/2 w-[58%] -translate-x-1/2 -translate-y-1/2" />
      </div>
    );
  }
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[19rem] sm:max-w-[26rem] lg:max-w-[32rem]">
      {/* Dark night-sky disc so the lotus and network keep their original glow on the light page. */}
      <div className="absolute -inset-[3%] rounded-full bg-[radial-gradient(circle_at_50%_45%,#1b1a4a,#111536_55%,#0a0e22)] shadow-[0_24px_60px_-20px_rgba(22,50,92,0.55)] ring-1 ring-line/60" />
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,rgba(123,44,255,0.35),rgba(8,123,255,0.14)_50%,transparent_70%)]" />
      <Globe className="absolute inset-0 h-full w-full opacity-80" />
      <div className="orbit absolute inset-[2%] rounded-full border border-[#7B2CFF]/30">
        <span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#00D9FF] shadow-[0_0_14px_#00D9FF]" />
      </div>
      <div className="orbit absolute inset-[15%] rounded-full border border-dashed border-[#087BFF]/30 [animation-direction:reverse] [animation-duration:40s]">
        <span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-[#7B2CFF] shadow-[0_0_12px_#7B2CFF]" />
      </div>
      <div className="absolute inset-[22%] rounded-full bg-[radial-gradient(circle,rgba(8,13,28,0.85),transparent_70%)]" />
      <img src="/logo-mark.webp" alt="" width={320} height={206} {...{ fetchpriority: 'high' }} decoding="async" className="absolute left-1/2 top-1/2 w-[58%] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_28px_rgba(123,44,255,0.65)]" />
      {PARTICLES.map(([left, top, delay]) => (
        <span key={`${left}-${top}`} className="particle absolute h-1 w-1 rounded-full bg-[#00D9FF]" style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${delay}s` }} />
      ))}
    </div>
  );
}

export interface HeroConfig {
  kicker: string; subKicker: string; line1: string; line2: string; description: string;
  registerText: string; registerUrl: string; exploreText: string; exploreUrl: string; countdownLabel: string; animation: boolean;
}

export default function Hero({ config }: { config: HeroConfig }) {
  const { event } = useEvent();
  const shows = useShows();
  const zone = useZone();
  // The date and time come from the event settings in the admin, never from this file.
  const start = event?.startTime ?? '';
  const end = event?.endTime ?? '';
  return (
    <section id="home" className="aurora relative overflow-hidden">
      <div className="container-x relative py-10 sm:py-14 lg:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="text-center lg:text-left">
            <p className="font-display text-sm font-bold uppercase tracking-[0.32em] text-electric sm:text-base">{config.kicker}</p>
            {config.subKicker && <p className="mt-1 text-xs font-semibold uppercase tracking-[0.3em] text-soft sm:text-sm">{config.subKicker}</p>}
            <h1 className="mt-5 font-display text-[clamp(1.85rem,9.2vw,2.4rem)] font-bold leading-[1.08] tracking-tight sm:text-6xl lg:text-[3.6rem] min-[1440px]:text-7xl">
              <span className="block text-ice">{config.line1}</span>
              {config.line2 && <span className="block text-neon">{config.line2}</span>}
            </h1>
            {config.description && <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-soft sm:text-xl lg:mx-0">{config.description}</p>}
            {start && (
              <>
                <p className="mt-6 inline-block rounded-full border border-neon/30 bg-neon/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-neon sm:text-sm">{day(start)}</p>
                <div className="mt-3 flex flex-col items-center gap-2 lg:items-start">
                  <p className="font-display text-base font-semibold text-ice sm:text-lg">{timeRange(start, end)} <span className="text-sm font-normal text-soft">· {zone.replace(/_/g, ' ')}</span></p>
                  <p className="text-xs text-soft">{zone === localZone ? 'Event time is displayed in your local time zone.' : 'Event time is displayed in the time zone you selected.'}</p>
                  <TimeZoneSelect />
                </div>
              </>
            )}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              {shows('registration') && <Link to={config.registerUrl} className="btn-primary sm:px-8">{config.registerText}</Link>}
              <Link to={config.exploreUrl} className="btn-ghost sm:px-8">{config.exploreText}</Link>
            </div>
          </motion.div>
          <Visual animated={config.animation} />
        </div>
        {start && shows('countdown') && <div className="mt-10 lg:mt-12"><Countdown to={start} end={end} label={config.countdownLabel} /></div>}
      </div>
    </section>
  );
}
